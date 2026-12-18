#!/usr/bin/env node
// Deploy RestockPool to Stellar testnet using the JS SDK (upload wasm, create
// contract with constructor args), acquire Circle testnet USDC via the testnet
// DEX, and write deployments/testnet.json.
import crypto from "node:crypto";
import fs from "node:fs";
import { Address, Asset, Operation } from "@stellar/stellar-sdk";
import {
  addr,
  buildTx,
  deriveContractId,
  ensureFunded,
  explorerContract,
  explorerTx,
  formatUsdc,
  horizon,
  loadOrCreateKeys,
  readJson,
  ROLES,
  server,
  simulateView,
  submitClassic,
  submitSoroban,
  usdcBalance,
  USDC_ASSET,
  USDC_ISSUER,
  USDC_SAC,
  WASM_PATH,
  DEPLOYMENT_PATH,
  ONE_USDC,
  jsonReplacer,
  writeJson,
} from "./lib.mjs";

const logLines = [];
function log(msg) {
  console.log(msg);
  logLines.push(msg);
}

function fmtUsdc(baseUnits) {
  return `${formatUsdc(baseUnits)} USDC`;
}

const ROLE_DESCRIPTIONS = {
  admin: "admin / underwriter / contract deployer",
  lp: "liquidity provider",
  merchant: "borrowing merchant",
  customer: "checkout customer",
};

async function hasUsdcTrustline(pub) {
  const acct = await horizon.loadAccount(pub);
  return acct.balances.some((b) => b.asset_code === "USDC" && b.asset_issuer === USDC_ISSUER);
}

async function waitForUsdc(pub, sourcePub, target, label) {
  for (let i = 0; i < 20; i++) {
    try {
      const bal = await usdcBalance(pub, sourcePub);
      if (bal >= target) return bal;
    } catch {
      // RPC simulation may lag a ledger right after account creation; retry.
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  const bal = await usdcBalance(pub, sourcePub);
  throw new Error(`${label}: USDC balance ${fmtUsdc(bal)} < target ${fmtUsdc(target)} after waiting`);
}

async function ensureTrustline(role, kp, funding) {
  const pub = kp.publicKey();
  if (await hasUsdcTrustline(pub)) {
    log(`  ${role}: USDC trustline present`);
    return;
  }
  log(`  ${role}: creating USDC trustline`);
  const tx = await buildTx(kp, Operation.changeTrust({ asset: USDC_ASSET }));
  const res = await submitClassic(tx, [kp]);
  funding.push({
    role,
    action: "change_trust",
    asset: `USDC:${USDC_ISSUER}`,
    tx: res.hash,
    ledger: res.ledger,
    explorer: explorerTx(res.hash),
  });
  log(`  ${role}: change_trust tx ${res.hash}`);
}

async function ensureUsdc(role, kp, targetUsdc, funding) {
  const pub = kp.publicKey();
  const target = BigInt(targetUsdc) * ONE_USDC;
  let bal = await usdcBalance(pub, pub);
  log(`  ${role}: ${fmtUsdc(bal)} (target ${targetUsdc})`);
  if (bal >= target) return;

  const deficit = target - bal;
  const deficitUsdc = Number(deficit) / Number(ONE_USDC);
  // Testnet order book has USDC asks around 9.1 XLM/USDC; 15 XLM/USDC send max
  // leaves generous room for slippage. Friendbot funds each account with 10k XLM.
  const sendMax = (deficitUsdc * 15).toFixed(7);
  const destAmount = formatUsdc(deficit);
  log(`  ${role}: path payment XLM -> USDC, dest ${destAmount}, sendMax ${sendMax} XLM`);

  const tx = await buildTx(
    kp,
    Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      sendMax,
      destination: pub,
      destAsset: USDC_ASSET,
      destAmount,
      path: [],
    }),
  );
  const res = await submitClassic(tx, [kp]);
  funding.push({
    role,
    action: "path_payment_xlm_to_usdc",
    send_max_xlm: sendMax,
    dest_amount_usdc: destAmount,
    tx: res.hash,
    ledger: res.ledger,
    explorer: explorerTx(res.hash),
  });
  log(`  ${role}: path payment tx ${res.hash}`);

  bal = await waitForUsdc(pub, pub, target, role);
  log(`  ${role}: acquired ${fmtUsdc(bal)}`);
}

async function main() {
  const keys = loadOrCreateKeys();
  log(`Restock P1 deploy — ${new Date().toISOString()}`);
  log(`RPC ${process.env.SOROBAN_RPC_URL || "https://soroban-testnet.stellar.org"}`);
  const publicKeys = Object.fromEntries(ROLES.map((r) => [r, keys[r].publicKey()]));
  for (const role of ROLES) log(`key ${role}: ${publicKeys[role]}`);

  if (fs.existsSync(DEPLOYMENT_PATH) && !process.env.REDEPLOY) {
    const existing = readJson(DEPLOYMENT_PATH);
    log(`deployment already recorded: ${existing.contract?.contract_id} (set REDEPLOY=1 to redeploy)`);
    return;
  }

  log("\n[1/6] Friendbot funding");
  for (const role of ROLES) {
    const created = await ensureFunded(keys[role], log);
    log(`  ${role}: ${created ? "created + funded" : "already funded"}`);
  }

  log("\n[2/6] Circle testnet USDC SAC");
  let sacDeployedByUs = false;
  let sacDeployTx = null;
  // RPC simulation can lag a ledger behind Horizon right after account creation.
  let sacProbe = null;
  for (let i = 0; i < 8; i++) {
    try {
      sacProbe = await simulateView(USDC_SAC, "decimals", [], publicKeys.admin);
      break;
    } catch (err) {
      log(`  probe ${i + 1}/8 failed (${String(err.message).slice(0, 90)}); retrying`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  if (sacProbe !== null) {
    log(`  USDC SAC ${USDC_SAC} live (decimals=${sacProbe})`);
  } else {
    log(`  USDC SAC probe failed; attempting create_stellar_asset_contract for USDC:${USDC_ISSUER}`);
    try {
      const tx = await buildTx(keys.admin, Operation.createStellarAssetContract({ asset: USDC_ASSET }));
      const res = await submitSoroban(tx, [keys.admin], "create-usdc-sac");
      sacDeployedByUs = true;
      sacDeployTx = res.hash;
      log(`  SAC deploy tx ${res.hash}`);
    } catch (err) {
      if (!/ExistingValue/.test(String(err.message || err))) throw err;
      log("  SAC already exists on-chain (ExistingValue); continuing with existing Circle USDC SAC");
    }
  }

  log("\n[3/6] USDC trustlines + acquire USDC for LP (100) and customer (15) via testnet DEX");
  const funding = [];
  for (const role of ROLES) await ensureTrustline(role, keys[role], funding);
  await ensureUsdc("lp", keys.lp, 100, funding);
  await ensureUsdc("customer", keys.customer, 15, funding);

  log("\n[4/6] Upload RestockPool wasm");
  if (!fs.existsSync(WASM_PATH)) throw new Error(`wasm not found at ${WASM_PATH}; build it first`);
  const wasm = fs.readFileSync(WASM_PATH);
  const wasmHashBuf = crypto.createHash("sha256").update(wasm).digest();
  const wasmHashHex = wasmHashBuf.toString("hex");
  log(`  wasm ${WASM_PATH} (${wasm.length} bytes)`);
  log(`  sha256 ${wasmHashHex}`);

  const uploadTx = await buildTx(keys.admin, Operation.uploadContractWasm({ wasm }));
  const upload = await submitSoroban(uploadTx, [keys.admin], "upload-wasm");
  log(`  upload tx ${upload.hash} (ledger ${upload.ledger})`);
  log(`  ${explorerTx(upload.hash)}`);

  log("\n[5/6] Deploy RestockPool with constructor(admin, usdc)");
  const salt = crypto.randomBytes(32);
  const contractId = deriveContractId(keys.admin.publicKey(), salt);
  const constructorArgs = [addr(keys.admin.publicKey()), addr(USDC_SAC)];
  const deployOp = Operation.createCustomContract({
    address: new Address(keys.admin.publicKey()),
    wasmHash: wasmHashBuf,
    salt,
    constructorArgs,
  });
  const deployTx = await buildTx(keys.admin, deployOp);
  const deploy = await submitSoroban(deployTx, [keys.admin], "deploy-contract");
  log(`  contract id ${contractId}`);
  log(`  deploy tx ${deploy.hash} (ledger ${deploy.ledger})`);
  log(`  ${explorerContract(contractId)}`);

  log("\n[6/6] Verify constructor state via simulation");
  const adminView = await simulateView(contractId, "admin", [], publicKeys.admin);
  const usdcView = await simulateView(contractId, "usdc", [], publicKeys.admin);
  const state0 = await simulateView(contractId, "pool_state", [], publicKeys.admin);
  log(`  admin() = ${adminView}`);
  log(`  usdc()  = ${usdcView}`);
  log(`  pool_state() = ${JSON.stringify(state0, jsonReplacer)}`);
  if (adminView !== publicKeys.admin) throw new Error("constructor admin mismatch");
  if (usdcView !== USDC_SAC) throw new Error("constructor usdc mismatch");

  const deployment = {
    project: "Restock",
    phase: "P1",
    network: "testnet",
    network_passphrase: "Test SDF Network ; September 2015",
    rpc_url: process.env.SOROBAN_RPC_URL || "https://soroban-testnet.stellar.org",
    horizon_url: "https://horizon-testnet.stellar.org",
    explorer: "https://stellar.expert/explorer/testnet",
    deployed_at: new Date().toISOString(),
    deployer_tool: "scripts/deploy-testnet.mjs (Node + @stellar/stellar-sdk 17.4.0; stellar CLI prebuilt binary requires glibc >= 2.34, host has 2.31)",
    contract: {
      name: "RestockPool",
      contract_id: contractId,
      wasm_hash: wasmHashHex,
      wasm_size_bytes: wasm.length,
      upload_tx: upload.hash,
      upload_ledger: upload.ledger,
      deploy_tx: deploy.hash,
      deploy_ledger: deploy.ledger,
      salt: salt.toString("hex"),
      deployer: publicKeys.admin,
      explorer: explorerContract(contractId),
      constructor_args: { admin: publicKeys.admin, usdc_sac: USDC_SAC },
    },
    token: {
      symbol: "USDC",
      asset: `USDC:${USDC_ISSUER}`,
      sac: USDC_SAC,
      decimals: 7,
      source: "Circle testnet USDC acquired via Stellar testnet DEX path payment (XLM -> USDC)",
      sac_deployed_by_us: sacDeployedByUs,
      sac_deploy_tx: sacDeployTx,
    },
    accounts: Object.fromEntries(
      ROLES.map((role) => [
        role,
        Object.assign(
          { public_key: publicKeys[role], role: ROLE_DESCRIPTIONS[role] },
          role === "admin" || role === "lp" || role === "merchant" || role === "customer"
            ? { initial_xlm: "10000 (friendbot)" }
            : {},
        ),
      ]),
    ),
    funding,
    flow: [],
  };
  writeJson(DEPLOYMENT_PATH, deployment);
  fs.mkdirSync("deploy", { recursive: true });
  fs.writeFileSync("deploy/deploy.log", logLines.join("\n") + "\n");
  log(`\nwrote ${DEPLOYMENT_PATH} and deploy/deploy.log`);
}

main().catch((err) => {
  console.error("\nDEPLOY FAILED:", err?.stack || err);
  try {
    fs.mkdirSync("deploy", { recursive: true });
    fs.writeFileSync("deploy/deploy.log", logLines.join("\n") + `\nDEPLOY FAILED: ${err?.message || err}\n`);
  } catch {}
  process.exit(1);
});
