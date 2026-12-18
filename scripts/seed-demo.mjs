#!/usr/bin/env node
// Restock P2 seed + demo loop on Stellar testnet.
//
// 1. Creates 9 demo customer accounts (+ a fresh "new merchant" used to prove
//    the underwriting refusal path) and funds them with XLM via Friendbot and
//    Circle testnet USDC via the testnet DEX.
// 2. Seeds 27 real classic USDC payments to the demo merchant from those 9
//    payers (460 USDC, 9 unique payers) so underwriting has real Horizon
//    history to score.
// 3. Runs underwriting against the deployed RestockPool, saves
//    deploy/underwrite.json + .txt, then uses the exact computed terms for
//    set_offer on-chain:
//      LP deposit 100 USDC -> set_offer -> accept_advance 50 USDC ->
//      two 10 USDC checkout sales through pay() (atomic split).
//    The script stops with a live, partially repaid advance so the web app
//    can render real state. P1 already proved full repayment + LP withdraw.
//
// Idempotent: rerunning after completion prints the recorded summary. Use
// RESEED=1 after a fresh deployment to seed again.
import fs from "node:fs";
import path from "node:path";
import { Asset, Keypair, Operation, nativeToScVal } from "@stellar/stellar-sdk";
import {
  DEPLOYMENT_PATH,
  HORIZON_URL,
  ONE_USDC,
  ROOT,
  USDC_ASSET,
  USDC_ISSUER,
  addr,
  amountArg,
  buildTx,
  ensureFunded,
  explorerTx,
  formatUsdc,
  horizon,
  invoke,
  jsonReplacer,
  readJson,
  server,
  simulateView,
  sleep,
  submitClassic,
  u32,
  usdcBalance,
  writeJson,
} from "./lib.mjs";
import {
  renderUnderwritingText,
  underwriteMerchant,
  usdcToUnits,
} from "./underwriting.mjs";

const DEMO_KEYS_PATH = path.join(ROOT, ".keys", "demo-accounts.json");
const LOG_PATH = path.join(ROOT, "deploy", "seed-demo.log");
const PAYER_COUNT = 9;

// 27 sales across 9 payers, 460 USDC total, largest payer 60 USDC (13.04%).
// Round-robin order makes the history look like ordinary interleaved sales.
const PAYER_PLAN = [
  [16, 14, 12, 10],
  [18, 16, 14, 12],
  [20, 15, 12, 10],
  [22, 18, 14],
  [25, 20, 15],
  [28, 20, 12],
  [30, 20],
  [24, 16],
  [14, 13],
];

function buildSalesPlan() {
  const queues = PAYER_PLAN.map((q) => [...q]);
  const plan = [];
  while (queues.some((q) => q.length)) {
    for (let p = 0; p < queues.length; p++) {
      if (queues[p].length) plan.push({ payer: p, amount_usdc: queues[p].shift() });
    }
  }
  return plan;
}

const logLines = [];
function log(msg) {
  console.log(msg);
  logLines.push(msg);
}
function flushLog() {
  fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });
  fs.writeFileSync(LOG_PATH, logLines.join("\n") + "\n");
}

function usdcArg(amountUsdc) {
  return nativeToScVal(usdcToUnits(amountUsdc), { type: "i128" });
}

function loadOrCreateDemoAccounts() {
  if (fs.existsSync(DEMO_KEYS_PATH)) {
    const raw = readJson(DEMO_KEYS_PATH);
    return {
      payers: raw.payers.map((p) => ({ ...p, kp: Keypair.fromSecret(p.secret) })),
      newmerchant: { ...raw.newmerchant, kp: Keypair.fromSecret(raw.newmerchant.secret) },
    };
  }
  const payers = [];
  for (let i = 1; i <= PAYER_COUNT; i++) {
    const kp = Keypair.random();
    payers.push({
      label: `customer-${String(i).padStart(2, "0")}`,
      public_key: kp.publicKey(),
      secret: kp.secret(),
      kp,
    });
  }
  const nm = Keypair.random();
  const newmerchant = {
    label: "new-merchant-no-history",
    public_key: nm.publicKey(),
    secret: nm.secret(),
    kp: nm,
  };
  fs.mkdirSync(path.dirname(DEMO_KEYS_PATH), { recursive: true });
  fs.writeFileSync(
    DEMO_KEYS_PATH,
    JSON.stringify(
      {
        note: "testnet-only demo keys for Restock P2 — never commit .keys/ and never use on mainnet",
        payers: payers.map(({ label, public_key, secret }) => ({ label, public_key, secret })),
        newmerchant: {
          label: newmerchant.label,
          public_key: newmerchant.public_key,
          secret: newmerchant.secret,
        },
      },
      null,
      2,
    ) + "\n",
    { mode: 0o600 },
  );
  return { payers, newmerchant };
}

function horizonUsdc(pub) {
  return horizon.loadAccount(pub).then((acct) => {
    const b = acct.balances.find(
      (x) => x.asset_code === "USDC" && x.asset_issuer === USDC_ISSUER,
    );
    return b ? BigInt(Math.round(Number(b.balance) * 1e7)) : 0n;
  });
}

async function hasTrustline(pub) {
  const acct = await horizon.loadAccount(pub);
  return acct.balances.some(
    (b) => b.asset_code === "USDC" && b.asset_issuer === USDC_ISSUER,
  );
}

// Rebuild + resubmit on classic errors (e.g. txBadSeq if Horizon lags).
async function classicRebuild(sourceKp, makeOp, label) {
  let lastErr;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const tx = await buildTx(sourceKp, makeOp());
      return await submitClassic(tx, [sourceKp]);
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || err);
      log(`    retry ${attempt}/5 (${label}): ${msg.slice(0, 140)}`);
      await sleep(1500 * attempt);
    }
  }
  throw lastErr;
}

async function acquireUsdc(label, kp, targetUnits) {
  const pub = kp.publicKey();
  await ensureFunded(kp, log);
  let bal = await horizonUsdc(pub);
  if (bal >= targetUnits) {
    log(`  ${label}: ${formatUsdc(bal)} USDC already (target ${formatUsdc(targetUnits)})`);
    return;
  }
  if (!(await hasTrustline(pub))) {
    log(`  ${label}: creating USDC trustline`);
    await classicRebuild(kp, () => Operation.changeTrust({ asset: USDC_ASSET }), `${label}:trust`);
    await sleep(400);
  }
  bal = await horizonUsdc(pub);
  if (bal >= targetUnits) return;
  const deficit = targetUnits - bal;
  const deficitUsdc = Number(deficit) / 1e7;
  const sendMax = (deficitUsdc * 15).toFixed(7);
  log(`  ${label}: buying ${formatUsdc(deficit)} USDC via DEX path payment (max ${sendMax} XLM)`);
  const sendAsset = Asset.native();
  const res = await classicRebuild(
    kp,
    () =>
      Operation.pathPaymentStrictReceive({
        sendAsset,
        sendMax,
        destination: pub,
        destAsset: USDC_ASSET,
        destAmount: formatUsdc(deficit),
        path: [],
      }),
    `${label}:pathpay`,
  );
  log(`    tx ${res.hash} (ledger ${res.ledger})`);
  for (let i = 0; i < 20; i++) {
    bal = await horizonUsdc(pub);
    if (bal >= targetUnits) break;
    await sleep(800);
  }
  log(`  ${label}: now ${formatUsdc(bal)} USDC`);
  if (bal < targetUnits) throw new Error(`${label}: USDC top-up did not land`);
}

async function main() {
  const keysRaw = readJson(path.join(ROOT, ".keys", "testnet.json"));
  const admin = Keypair.fromSecret(keysRaw.admin.secret);
  const lp = Keypair.fromSecret(keysRaw.lp.secret);
  const merchant = Keypair.fromSecret(keysRaw.merchant.secret);
  const customer = Keypair.fromSecret(keysRaw.customer.secret);
  const demos = loadOrCreateDemoAccounts();

  const dep = readJson(DEPLOYMENT_PATH);
  const cid = dep.contract.contract_id;
  const adminPub = admin.publicKey();
  const merchantPub = merchant.publicKey();

  log(`Restock P2 seed-demo — ${new Date().toISOString()}`);
  log(`contract ${cid}`);
  log(`merchant ${merchantPub}`);
  log("");

  const adminView = await simulateView(cid, "admin", [], adminPub);
  if (adminView !== adminPub) throw new Error("contract admin mismatch");

  const getPool = async () => {
    const st = await simulateView(cid, "pool_state", [], adminPub);
    return {
      total_assets: BigInt(st.total_assets),
      total_shares: BigInt(st.total_shares),
      available_liquidity: BigInt(st.available_liquidity),
      total_receivable: BigInt(st.total_receivable),
      utilization_bps: Number(st.utilization_bps),
      max_utilization_bps: Number(st.max_utilization_bps),
    };
  };
  const getAdvance = async () => {
    const adv = await simulateView(cid, "advance_state", [addr(merchantPub)], adminPub);
    if (!adv) return null;
    return {
      id: BigInt(adv.id),
      merchant: String(adv.merchant),
      principal: BigInt(adv.principal),
      owed: BigInt(adv.owed),
      factor_bps: Number(adv.factor_bps),
      split_bps: Number(adv.split_bps),
      started_ledger: Number(adv.started_ledger),
    };
  };
  const getSharesLp = async () =>
    BigInt(await simulateView(cid, "shares_of", [addr(lp.publicKey())], adminPub));
  const getBalances = async () => ({
    lp_usdc: await usdcBalance(lp.publicKey(), adminPub),
    merchant_usdc: await usdcBalance(merchantPub, adminPub),
    customer_usdc: await usdcBalance(customer.publicKey(), adminPub),
    pool_usdc: await usdcBalance(cid, adminPub),
  });
  const snapshot = async () => ({
    pool_state: await getPool(),
    advance_state: await getAdvance(),
    shares_of_lp: await getSharesLp(),
    balances: await getBalances(),
  });

  if (dep.p2?.completed_at && !process.env.RESEED) {
    log(`P2 already seeded at ${dep.p2.completed_at} — skipping (set RESEED=1 to force).`);
    log(
      `Recorded: ${dep.p2.sales?.length || 0} seeded sales, ${dep.p2.flow?.length || 0} flow steps; ` +
        `underwriting decision ${dep.p2.underwriting?.decision}, score ${dep.p2.underwriting?.score?.value}.`,
    );
    flushLog();
    return;
  }

  if (!dep.p2) dep.p2 = { started_at: new Date().toISOString(), network: "testnet", sales: [], flow: [] };
  if (!dep.p2.flow) dep.p2.flow = [];
  if (!dep.p2.sales) dep.p2.sales = [];

  // Ensure demo accounts exist on-chain and have USDC.
  const plan = buildSalesPlan();
  const perPayerTarget = PAYER_PLAN.map(
    (arr) => BigInt(arr.reduce((a, b) => a + b, 0)) * ONE_USDC,
  );
  if (!dep.p2.sales.length) {
    log(`[seed] funding ${PAYER_COUNT} demo payer accounts + new merchant`);
    for (let i = 0; i < demos.payers.length; i++) {
      const p = demos.payers[i];
      await acquireUsdc(`${p.label} (${p.public_key.slice(0, 6)}…)`, p.kp, perPayerTarget[i]);
    }
    await ensureFunded(demos.newmerchant.kp, log);
    log(`  newmerchant ${demos.newmerchant.public_key} funded (no sales history)`);
    // Customer needs 20 USDC for the two P2 storefront sales.
    await acquireUsdc("customer", customer, 20n * ONE_USDC);
    // LP needs 100 USDC for the deposit.
    await acquireUsdc("lp", lp, 100n * ONE_USDC);
    log("");
  }

  // 1. Seed real classic USDC payments to the merchant.
  if (!dep.p2.sales.length) {
    log(`[seed] seeding ${plan.length} USDC sales payments (460 USDC across 9 payers)`);
    const startN = 1;
    for (let i = 0; i < plan.length; i++) {
      const { payer, amount_usdc } = plan[i];
      const p = demos.payers[payer];
      const res = await classicRebuild(
        p.kp,
        () =>
          Operation.payment({
            destination: merchantPub,
            asset: USDC_ASSET,
            amount: Number(amount_usdc).toFixed(7),
          }),
        `sale-${i + 1}`,
      );
      dep.p2.sales.push({
        n: startN + i,
        payer_label: p.label,
        payer: p.public_key,
        amount_usdc: Number(amount_usdc).toFixed(2),
        asset: `USDC:${USDC_ISSUER}`,
        tx: res.hash,
        ledger: res.ledger,
        explorer: explorerTx(res.hash),
        created_at: new Date().toISOString(),
      });
      if ((i + 1) % 5 === 0 || i === plan.length - 1) {
        log(`  ${i + 1}/${plan.length} sales submitted (last tx ${res.hash.slice(0, 12)}…)`);
        writeJson(DEPLOYMENT_PATH, dep);
      }
      await sleep(250);
    }
    log("");
    writeJson(DEPLOYMENT_PATH, dep);
  } else {
    log(`[seed] ${dep.p2.sales.length} sales already recorded — skipping seeding`);
  }

  // 2. LP deposit 100 USDC (pool starts empty at end of P1).
  let pool = await getPool();
  let sharesLp = await getSharesLp();
  if (pool.total_assets === 0n && sharesLp === 0n) {
    log("[1/5] LP deposits 100 USDC");
    const res = await invoke(cid, "deposit", [addr(lp.publicKey()), amountArg(100)], lp, "p2_deposit");
    const shares = BigInt(res.value);
    if (shares !== 100n * ONE_USDC) throw new Error(`unexpected deposit shares ${shares}`);
    sharesLp = shares;
    pool = await getPool();
    log(`  tx ${res.hash} (ledger ${res.ledger}); shares ${formatUsdc(shares)}; pool TVL ${formatUsdc(pool.total_assets)}`);
    dep.p2.flow.push({
      step: 1,
      name: "lp_deposit",
      label: "LP deposits 100 USDC (P2 live position)",
      contract_fn: "deposit",
      caller: "lp",
      inputs: { lp: lp.publicKey(), amount_usdc: "100" },
      tx: res.hash,
      ledger: res.ledger,
      explorer: explorerTx(res.hash),
      result: { shares: shares.toString() },
      pool_state: pool,
      balances: await getBalances(),
    });
    writeJson(DEPLOYMENT_PATH, dep);
  } else {
    log(`[1/5] pool already funded (TVL ${formatUsdc(pool.total_assets)}) — skipping deposit`);
  }

  // 3. Underwrite from Horizon + live pool, then set the exact offer on-chain.
  if (!dep.p2.underwriting) {
    log("[2/5] Underwriting merchant from Horizon sales history + live pool");
    const latest = await server.getLatestLedger();
    const expiresLedger = latest.sequence + 5000;
    pool = await getPool();
    const report = await underwriteMerchant({
      merchant: merchantPub,
      pool,
      horizonUrl: HORIZON_URL,
      expiresLedger,
    });
    report.contract = { contract_id: cid, explorer: dep.contract.explorer };
    report.pool_source = "soroban-rpc";
    fs.mkdirSync(path.join(ROOT, "deploy"), { recursive: true });
    writeJson(path.join(ROOT, "deploy", "underwrite.json"), report);
    fs.writeFileSync(path.join(ROOT, "deploy", "underwrite.txt"), renderUnderwritingText(report));
    dep.p2.underwriting = report;
    writeJson(DEPLOYMENT_PATH, dep);
    log(`  decision ${report.decision}; score ${report.score.raw} -> ${report.offer.score}; ` +
      `V30 ${report.metrics.volume30_usdc} USDC, N30 ${report.metrics.count30}, U30 ${report.metrics.unique_payers30}`);
    log(`  offer: limit ${report.offer.limit_usdc} USDC, factor ${report.offer.factor_bps} bps, split ${report.offer.split_bps} bps, expires ${expiresLedger}`);
    if (report.decision !== "APPROVED") {
      throw new Error(
        `Underwriting refused: ${report.refusal_reasons.map((r) => `${r.code}: ${r.message}`).join("; ")}`,
      );
    }
  } else {
    log(`[2/5] underwriting already recorded (${dep.p2.underwriting.decision})`);
  }

  if (!dep.p2.flow.some((s) => s.name === "set_offer")) {
    log("[3/5] Admin sets on-chain offer from underwriting output");
    const offer = dep.p2.underwriting.offer;
    const existingOffer = await simulateView(cid, "offer", [addr(merchantPub)], adminPub);
    if (existingOffer) throw new Error("an offer already exists on-chain; refusing to overwrite");
    const res = await invoke(
      cid,
      "set_offer",
      [
        addr(adminPub),
        addr(merchantPub),
        usdcArg(offer.limit_usdc),
        u32(offer.factor_bps),
        u32(offer.split_bps),
        u32(offer.expires_ledger),
        u32(offer.score),
      ],
      admin,
      "p2_set_offer",
    );
    const view = await simulateView(cid, "offer", [addr(merchantPub)], adminPub);
    if (!view) throw new Error("offer not found after set_offer");
    if (BigInt(view.limit) !== usdcToUnits(offer.limit_usdc)) throw new Error("offer limit mismatch");
    if (Number(view.factor_bps) !== offer.factor_bps) throw new Error("offer factor mismatch");
    if (Number(view.split_bps) !== offer.split_bps) throw new Error("offer split mismatch");
    if (Number(view.score) !== offer.score) throw new Error("offer score mismatch");
    log(`  tx ${res.hash} (ledger ${res.ledger}); limit ${formatUsdc(BigInt(view.limit))}, factor ${view.factor_bps}, split ${view.split_bps}, score ${view.score}`);
    dep.p2.flow.push({
      step: 2,
      name: "set_offer",
      label: `Admin sets offer from underwriting (limit ${offer.limit_usdc} USDC, factor ${offer.factor_bps} bps, split ${offer.split_bps} bps, score ${offer.score})`,
      contract_fn: "set_offer",
      caller: "admin",
      inputs: {
        admin: adminPub,
        merchant: merchantPub,
        limit_usdc: String(offer.limit_usdc),
        factor_bps: offer.factor_bps,
        split_bps: offer.split_bps,
        expires_ledger: offer.expires_ledger,
        score: offer.score,
      },
      tx: res.hash,
      ledger: res.ledger,
      explorer: explorerTx(res.hash),
      result: {
        offer: {
          limit: BigInt(view.limit).toString(),
          factor_bps: Number(view.factor_bps),
          split_bps: Number(view.split_bps),
          expires_ledger: Number(view.expires_ledger),
          score: Number(view.score),
        },
      },
      pool_state: await getPool(),
      balances: await getBalances(),
    });
    writeJson(DEPLOYMENT_PATH, dep);
  } else {
    log("[3/5] offer already set — skipping");
  }

  // 4. Merchant accepts 50 USDC advance.
  let adv = await getAdvance();
  const hasActive = adv && adv.owed > 0n;
  if (!hasActive) {
    log("[4/5] Merchant accepts 50 USDC advance");
    const res = await invoke(
      cid,
      "accept_advance",
      [addr(merchantPub), amountArg(50)],
      merchant,
      "p2_accept_advance",
    );
    const advanceId = BigInt(res.value);
    adv = await getAdvance();
    if (!adv || adv.owed <= 0n) throw new Error("advance not active after accept_advance");
    const st = await getPool();
    const bals = await getBalances();
    log(`  tx ${res.hash} (ledger ${res.ledger}); advance #${advanceId}, principal ${formatUsdc(adv.principal)}, owed ${formatUsdc(adv.owed)}`);
    dep.p2.flow.push({
      step: 3,
      name: "accept_advance",
      label: "Merchant accepts 50 USDC advance",
      contract_fn: "accept_advance",
      caller: "merchant",
      inputs: { merchant: merchantPub, amount_usdc: "50" },
      tx: res.hash,
      ledger: res.ledger,
      explorer: explorerTx(res.hash),
      result: {
        advance_id: advanceId.toString(),
        advance: {
          id: adv.id.toString(),
          merchant: adv.merchant,
          principal: adv.principal.toString(),
          owed: adv.owed.toString(),
          factor_bps: adv.factor_bps,
          split_bps: adv.split_bps,
          started_ledger: adv.started_ledger,
        },
      },
      pool_state: st,
      balances: bals,
    });
    writeJson(DEPLOYMENT_PATH, dep);
  } else {
    log(`[4/5] advance already active (owed ${formatUsdc(adv.owed)}) — skipping`);
  }

  // 5. Two storefront sales via pay() — atomic split.
  const existingPays = dep.p2.flow.filter((s) => s.name === "sale_split");
  for (let i = existingPays.length; i < 2; i++) {
    const saleNo = i + 1;
    adv = await getAdvance();
    if (!adv || adv.owed <= 0n) throw new Error("no active advance for storefront sale");
    log(`[5/5] Checkout sale ${saleNo}: customer pays 10 USDC through pay()`);
    const res = await invoke(
      cid,
      "pay",
      [addr(customer.publicKey()), addr(merchantPub), amountArg(10)],
      customer,
      `p2_pay_${saleNo}`,
    );
    const out = {
      repaid: BigInt(res.value.repaid),
      merchant_amount: BigInt(res.value.merchant_amount),
      owed_after: BigInt(res.value.owed_after),
    };
    const expectedRepaid = (10n * ONE_USDC * BigInt(adv.split_bps)) / 10_000n;
    const minRepaid = expectedRepaid < adv.owed ? expectedRepaid : adv.owed;
    if (out.repaid !== minRepaid) {
      throw new Error(`split mismatch: expected repaid ${minRepaid}, got ${out.repaid}`);
    }
    if (out.repaid + out.merchant_amount !== 10n * ONE_USDC) {
      throw new Error("split does not conserve the sale amount");
    }
    adv = await getAdvance();
    const st = await getPool();
    const bals = await getBalances();
    log(`  tx ${res.hash} (ledger ${res.ledger}); repaid ${formatUsdc(out.repaid)} to pool, ${formatUsdc(out.merchant_amount)} to merchant, owed ${formatUsdc(out.owed_after)}`);
    dep.p2.flow.push({
      step: 3 + saleNo,
      name: "sale_split",
      label: `Customer pays 10 USDC through pay(); split ${(Number(out.repaid) / 1e7).toFixed(3)} pool / ${(Number(out.merchant_amount) / 1e7).toFixed(3)} merchant`,
      contract_fn: "pay",
      caller: "customer",
      inputs: {
        customer: customer.publicKey(),
        merchant: merchantPub,
        amount_usdc: "10",
      },
      tx: res.hash,
      ledger: res.ledger,
      explorer: explorerTx(res.hash),
      result: {
        repaid: out.repaid.toString(),
        merchant_amount: out.merchant_amount.toString(),
        owed_after: out.owed_after.toString(),
      },
      advance_state: {
        id: adv.id.toString(),
        merchant: adv.merchant,
        principal: adv.principal.toString(),
        owed: adv.owed.toString(),
        factor_bps: adv.factor_bps,
        split_bps: adv.split_bps,
        started_ledger: adv.started_ledger,
      },
      pool_state: st,
      balances: bals,
    });
    writeJson(DEPLOYMENT_PATH, dep);
  }

  // Final snapshot + metadata.
  const final = await snapshot();
  dep.p2.final_state = final;
  dep.p2.completed_at = dep.p2.completed_at || new Date().toISOString();
  dep.p2.summary = {
    sales_seeded: dep.p2.sales.length,
    sales_volume_usdc: "460.00",
    unique_payers: PAYER_COUNT,
    underwriting: {
      decision: dep.p2.underwriting.decision,
      score: dep.p2.underwriting.score.value,
      score_raw: dep.p2.underwriting.score.raw,
      limit_usdc: dep.p2.underwriting.offer.limit_usdc,
      factor_bps: dep.p2.underwriting.offer.factor_bps,
      split_bps: dep.p2.underwriting.offer.split_bps,
      expires_ledger: dep.p2.underwriting.offer.expires_ledger,
    },
    new_merchant: {
      address: demos.newmerchant.public_key,
      label: demos.newmerchant.label,
    },
    live_pool_state: {
      total_assets_usdc: formatUsdc(final.pool_state.total_assets),
      available_liquidity_usdc: formatUsdc(final.pool_state.available_liquidity),
      total_receivable_usdc: formatUsdc(final.pool_state.total_receivable),
      utilization_bps: final.pool_state.utilization_bps,
    },
    live_advance: final.advance_state
      ? {
          id: final.advance_state.id.toString(),
          principal_usdc: formatUsdc(final.advance_state.principal),
          owed_usdc: formatUsdc(final.advance_state.owed),
          factor_bps: final.advance_state.factor_bps,
          split_bps: final.advance_state.split_bps,
        }
      : null,
    demo_payers: demos.payers.map((p) => ({ label: p.label, public_key: p.public_key })),
  };
  writeJson(DEPLOYMENT_PATH, dep);

  log("");
  log("P2 seed complete.");
  log(`  seeded sales: ${dep.p2.sales.length} payments, 460 USDC, 9 payers`);
  log(`  underwriting: score ${dep.p2.underwriting.score.value}, limit ${dep.p2.underwriting.offer.limit_usdc} USDC, factor ${dep.p2.underwriting.offer.factor_bps} bps, split ${dep.p2.underwriting.offer.split_bps} bps`);
  log(`  pool: TVL ${formatUsdc(final.pool_state.total_assets)} USDC, cash ${formatUsdc(final.pool_state.available_liquidity)}, receivable ${formatUsdc(final.pool_state.total_receivable)}, utilization ${(final.pool_state.utilization_bps / 100).toFixed(2)}%`);
  if (final.advance_state) log(`  advance #${final.advance_state.id}: principal ${formatUsdc(final.advance_state.principal)}, owed ${formatUsdc(final.advance_state.owed)}`);
  log(`  wrote ${path.relative(ROOT, DEPLOYMENT_PATH)}, deploy/underwrite.json, deploy/underwrite.txt`);
  flushLog();

  console.log("\nP2 tx table:");
  for (const s of dep.p2.flow) console.log(`  ${s.step}. ${s.name.padEnd(15)} ${s.tx}`);
  console.log(`  seeded sales: ${dep.p2.sales.length} payments (see deployments/testnet.json p2.sales)`);
}

main().catch((err) => {
  console.error("\nSEED FAILED:", err?.stack || err);
  try {
    logLines.push(`\nSEED FAILED: ${err?.message || err}`);
    flushLog();
  } catch {}
  process.exit(1);
});
