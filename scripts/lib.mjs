import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  Address,
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  hash,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const RPC_URL = process.env.SOROBAN_RPC_URL || "https://soroban-testnet.stellar.org";
export const HORIZON_URL = process.env.HORIZON_URL || "https://horizon-testnet.stellar.org";
export const NETWORK_PASSPHRASE = Networks.TESTNET;
export const EXPLORER = "https://stellar.expert/explorer/testnet";
export const FRIENDBOT_URL = "https://friendbot.stellar.org";

// Circle testnet USDC (asset USDC:GBBD... with 7 decimals) and its SAC.
export const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
export const USDC_SAC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
export const USDC_ASSET = new Asset("USDC", USDC_ISSUER);
export const ONE_USDC = 10_000_000n;

export const KEYS_PATH = path.join(ROOT, ".keys", "testnet.json");
export const DEPLOYMENT_PATH = path.join(ROOT, "deployments", "testnet.json");
export const WASM_PATH = path.join(ROOT, "target", "wasm32v1-none", "release", "restock_pool.wasm");

export const ROLES = ["admin", "lp", "merchant", "customer"];

export const horizon = new Horizon.Server(HORIZON_URL);
export const server = new rpc.Server(RPC_URL);

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function jsonReplacer(_key, value) {
  return typeof value === "bigint" ? value.toString() : value;
}

export function writeJson(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(obj, jsonReplacer, 2) + "\n");
}

export function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

// --- keys -----------------------------------------------------------------

export function loadOrCreateKeys() {
  if (fs.existsSync(KEYS_PATH)) {
    const raw = readJson(KEYS_PATH);
    const out = {};
    for (const role of ROLES) {
      if (!raw[role]?.secret) throw new Error(`missing ${role} secret in ${KEYS_PATH}`);
      out[role] = Keypair.fromSecret(raw[role].secret);
    }
    return out;
  }

  const stored = {};
  const out = {};
  for (const role of ROLES) {
    const kp = Keypair.random();
    out[role] = kp;
    stored[role] = { public_key: kp.publicKey(), secret: kp.secret() };
  }
  fs.mkdirSync(path.dirname(KEYS_PATH), { recursive: true });
  fs.writeFileSync(KEYS_PATH, JSON.stringify(stored, null, 2) + "\n", { mode: 0o600 });
  return out;
}

// --- retries / funding ----------------------------------------------------

export async function withRetry(fn, label, attempts = 4) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || err);
      if (i === attempts || /simulation|Error\(|HostError|InvalidAction|UnreachableCodeReached/.test(msg)) break;
      console.warn(`  retry ${i}/${attempts} (${label}): ${msg.slice(0, 160)}`);
      await sleep(1500 * i);
    }
  }
  throw lastErr;
}

export async function accountExists(pub) {
  try {
    await horizon.loadAccount(pub);
    return true;
  } catch (err) {
    if (err?.response?.status === 404 || err?.name === "NotFoundError") return false;
    throw err;
  }
}

export async function ensureFunded(kp, log = () => {}) {
  if (await accountExists(kp.publicKey())) return false;
  log(`friendbot funding ${kp.publicKey()}`);
  const res = await fetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(kp.publicKey())}`);
  const body = await res.text();
  if (!res.ok && !/already|op_already_exists|create_account/i.test(body)) {
    throw new Error(`friendbot failed for ${kp.publicKey()}: ${res.status} ${body.slice(0, 300)}`);
  }
  for (let i = 0; i < 30; i++) {
    if (await accountExists(kp.publicKey())) return true;
    await sleep(1000);
  }
  throw new Error(`account ${kp.publicKey()} not visible on Horizon after friendbot`);
}

// --- args -----------------------------------------------------------------

export function addr(address) {
  return new Address(address).toScVal();
}

export function amountArg(usdcAmount) {
  const n = BigInt(usdcAmount);
  return nativeToScVal(n * ONE_USDC, { type: "i128" });
}

export function u32(n) {
  return nativeToScVal(n, { type: "u32" });
}

export function formatUsdc(baseUnits) {
  const v = BigInt(baseUnits);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const whole = abs / ONE_USDC;
  const frac = (abs % ONE_USDC).toString().padStart(7, "0");
  return `${neg ? "-" : ""}${whole}.${frac}`;
}

// --- transactions ---------------------------------------------------------

export async function buildTx(sourceKp, operations) {
  const account = await horizon.loadAccount(sourceKp.publicKey());
  const builder = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  }).setTimeout(120);
  for (const op of Array.isArray(operations) ? operations : [operations]) builder.addOperation(op);
  return builder.build();
}

export async function submitClassic(tx, signers) {
  for (const signer of signers) tx.sign(signer);
  const res = await withRetry(() => horizon.submitTransaction(tx), "classic-submit");
  return { hash: res.hash, ledger: res.ledger_attr ?? res.ledger };
}

export async function submitSoroban(tx, signers, label = "tx") {
  const prepared = await withRetry(() => server.prepareTransaction(tx), `${label}:prepare`, 3);
  for (const signer of signers) prepared.sign(signer);
  const sent = await withRetry(() => server.sendTransaction(prepared), `${label}:send`);
  if (sent.status === "ERROR") {
    throw new Error(
      `${label}: sendTransaction ERROR ${JSON.stringify(sent.errorResult ?? sent, jsonReplacer).slice(0, 600)}`,
    );
  }
  const res = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (res.status !== "SUCCESS") {
    throw new Error(
      `${label}: tx ${sent.hash} ended ${res.status} ${
        res.diagnosticEventsXdr ? JSON.stringify(res.diagnosticEventsXdr).slice(0, 600) : ""
      }`,
    );
  }
  return { hash: sent.hash, ledger: res.ledger, returnValue: res.returnValue };
}

export async function invoke(contractId, fn, args, callerKp, label = fn) {
  const tx = await buildTx(
    callerKp,
    Operation.invokeContractFunction({ contract: contractId, function: fn, args }),
  );
  const res = await submitSoroban(tx, [callerKp], label);
  const value = res.returnValue === undefined ? undefined : scValToNative(res.returnValue);
  return { ...res, value };
}

export async function simulateView(contractId, fn, args = [], sourcePub) {
  const account = await horizon.loadAccount(sourcePub);
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(Operation.invokeContractFunction({ contract: contractId, function: fn, args }))
    .setTimeout(60)
    .build();
  const sim = await withRetry(() => server.simulateTransaction(tx), `simulate:${fn}`, 3);
  if (rpc.Api.isSimulationError(sim)) {
    throw new Error(`simulate ${fn} failed: ${sim.error}`);
  }
  if (!sim.result?.retval) return undefined;
  return scValToNative(sim.result.retval);
}

export function explorerTx(hash) {
  return `${EXPLORER}/tx/${hash}`;
}

export function explorerContract(id) {
  return `${EXPLORER}/contract/${id}`;
}

// --- contract id derivation (matches host when using createCustomContract) --

export function deriveContractId(deployer, salt, networkPassphrase = NETWORK_PASSPHRASE) {
  const networkId = hash(Buffer.from(networkPassphrase));
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId,
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({
          address: new Address(deployer).toScAddress(),
          salt,
        }),
      ),
    }),
  );
  return StrKey.encodeContract(hash(preimage.toXDR()));
}

export async function usdcBalance(pub, sourcePub) {
  const b = await simulateView(USDC_SAC, "balance", [addr(pub)], sourcePub || pub);
  return BigInt(b ?? 0);
}

export { Address, Asset };

export async function tokenBalance(contractId, pub, sourcePub) {
  const b = await simulateView(contractId, "balance", [addr(pub)], sourcePub || pub);
  return BigInt(b ?? 0);
}
