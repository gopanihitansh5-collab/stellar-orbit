#!/usr/bin/env node
// Run the P1 Restock loop on Stellar testnet and record every tx hash:
// LP deposit 100 USDC -> set_offer (limit 60, factor 1.10, split 10%)
// -> accept_advance 50 USDC -> customer pay 10 USDC (1 to pool, 9 to merchant)
// -> merchant repay 54 USDC -> LP withdraw 100 shares (105 USDC).
import fs from "node:fs";
import {
  addr,
  amountArg,
  explorerTx,
  formatUsdc,
  invoke,
  loadOrCreateKeys,
  readJson,
  server,
  simulateView,
  u32,
  usdcBalance,
  writeJson,
  DEPLOYMENT_PATH,
  ONE_USDC,
} from "./lib.mjs";

const E = ONE_USDC;

function assertEq(actual, expected, label) {
  if (BigInt(actual) !== BigInt(expected)) {
    throw new Error(`ASSERT ${label}: expected ${expected}, got ${actual}`);
  }
}

function plain(value) {
  return JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
}

async function main() {
  const keys = loadOrCreateKeys();
  const dep = readJson(DEPLOYMENT_PATH);
  const cid = dep.contract.contract_id;
  const admin = keys.admin;
  const lp = keys.lp;
  const merchant = keys.merchant;
  const customer = keys.customer;

  const logLines = [`Restock P1 demo — ${new Date().toISOString()}`, `contract ${cid}`, ""];
  const log = (msg) => {
    console.log(msg);
    logLines.push(msg);
  };
  const flushLog = () => {
    fs.mkdirSync("deploy", { recursive: true });
    fs.writeFileSync("deploy/demo.log", logLines.join("\n") + "\n");
  };

  const state = async () => {
    const st = await simulateView(cid, "pool_state", [], admin.publicKey());
    return {
      total_assets: BigInt(st.total_assets),
      total_shares: BigInt(st.total_shares),
      available_liquidity: BigInt(st.available_liquidity),
      total_receivable: BigInt(st.total_receivable),
      utilization_bps: Number(st.utilization_bps),
      max_utilization_bps: Number(st.max_utilization_bps),
    };
  };
  const balances = async () => ({
    lp_usdc: await usdcBalance(lp.publicKey(), admin.publicKey()),
    merchant_usdc: await usdcBalance(merchant.publicKey(), admin.publicKey()),
    customer_usdc: await usdcBalance(customer.publicKey(), admin.publicKey()),
    pool_usdc: await usdcBalance(cid, admin.publicKey()),
  });
  const advanceState = async () => {
    const adv = await simulateView(cid, "advance_state", [addr(merchant.publicKey())], admin.publicKey());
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

  // Guard: this script runs once against an empty pool.
  const adminView = await simulateView(cid, "admin", [], admin.publicKey());
  if (adminView !== admin.publicKey()) throw new Error("contract admin mismatch");
  const before = await state();
  if (before.total_assets !== 0n || before.total_shares !== 0n) {
    throw new Error(
      `pool is not empty (assets ${before.total_assets}, shares ${before.total_shares}); set REDEPLOY=1 and re-run deploy-testnet.mjs first`,
    );
  }

  dep.flow = [];
  dep.initial_state = { pool_state: before, balances: await balances() };
  log(`initial pool_state: total_assets=${formatUsdc(before.total_assets)} shares=${before.total_shares} ` +
    `liquidity=${formatUsdc(before.available_liquidity)} receivable=${formatUsdc(before.total_receivable)}`);
  log(`initial balances: ${JSON.stringify(plain(dep.initial_state.balances))}`);
  log("");

  // 1. LP deposit 100 USDC
  log("[1/6] LP deposits 100 USDC");
  const depositRes = await invoke(cid, "deposit", [addr(lp.publicKey()), amountArg(100)], lp, "deposit");
  const shares = BigInt(depositRes.value);
  assertEq(shares, 100n * E, "deposit shares");
  const st1 = await state();
  assertEq(st1.total_assets, 100n * E, "total_assets after deposit");
  assertEq(st1.total_shares, 100n * E, "total_shares after deposit");
  assertEq(st1.total_receivable, 0n, "receivable after deposit");
  const sharesOfLp = BigInt(
    await simulateView(cid, "shares_of", [addr(lp.publicKey())], admin.publicKey()),
  );
  assertEq(sharesOfLp, 100n * E, "shares_of(lp)");
  log(`  tx ${depositRes.hash} (ledger ${depositRes.ledger})`);
  log(`  shares minted: ${formatUsdc(shares)}; pool total_assets ${formatUsdc(st1.total_assets)}`);
  dep.flow.push({
    step: 1,
    name: "lp_deposit",
    label: "LP deposits 100 USDC",
    contract_fn: "deposit",
    caller: "lp",
    inputs: { lp: lp.publicKey(), amount_usdc: "100" },
    tx: depositRes.hash,
    ledger: depositRes.ledger,
    explorer: explorerTx(depositRes.hash),
    result: { shares: shares.toString() },
    pool_state: st1,
    shares_of_lp: sharesOfLp,
    balances: await balances(),
  });
  writeJson(DEPLOYMENT_PATH, dep);
  flushLog();

  // 2. Admin sets offer
  log("[2/6] Admin sets offer: limit 60 USDC, factor 11,000 bps (1.10x), split 1,000 bps (10%), score 82");
  const latest = await server.getLatestLedger();
  const expiresLedger = latest.sequence + 5000;
  const offerRes = await invoke(
    cid,
    "set_offer",
    [
      addr(admin.publicKey()),
      addr(merchant.publicKey()),
      amountArg(60),
      u32(11_000),
      u32(1_000),
      u32(expiresLedger),
      u32(82),
    ],
    admin,
    "set_offer",
  );
  const offerView = await simulateView(cid, "offer", [addr(merchant.publicKey())], admin.publicKey());
  assertEq(offerView.limit, 60n * E, "offer limit");
  assertEq(offerView.factor_bps, 11_000, "offer factor_bps");
  assertEq(offerView.split_bps, 1_000, "offer split_bps");
  const offer = {
    limit: BigInt(offerView.limit),
    factor_bps: Number(offerView.factor_bps),
    split_bps: Number(offerView.split_bps),
    expires_ledger: Number(offerView.expires_ledger),
    score: Number(offerView.score),
  };
  log(`  tx ${offerRes.hash} (ledger ${offerRes.ledger}); expires_ledger ${offer.expires_ledger}`);
  dep.flow.push({
    step: 2,
    name: "set_offer",
    label: "Admin sets merchant offer",
    contract_fn: "set_offer",
    caller: "admin",
    inputs: {
      admin: admin.publicKey(),
      merchant: merchant.publicKey(),
      limit_usdc: "60",
      factor_bps: 11000,
      split_bps: 1000,
      expires_ledger: expiresLedger,
      score: 82,
    },
    tx: offerRes.hash,
    ledger: offerRes.ledger,
    explorer: explorerTx(offerRes.hash),
    result: { offer },
    pool_state: await state(),
    balances: await balances(),
  });
  writeJson(DEPLOYMENT_PATH, dep);
  flushLog();

  // 3. Merchant accepts advance of 50 USDC
  log("[3/6] Merchant accepts 50 USDC advance (owed = 50 * 1.10 = 55 USDC)");
  const advRes = await invoke(
    cid,
    "accept_advance",
    [addr(merchant.publicKey()), amountArg(50)],
    merchant,
    "accept_advance",
  );
  const advanceId = BigInt(advRes.value);
  assertEq(advanceId, 1n, "advance id");
  const adv1 = await advanceState();
  assertEq(adv1.principal, 50n * E, "advance principal");
  assertEq(adv1.owed, 55n * E, "advance owed");
  const st3 = await state();
  assertEq(st3.available_liquidity, 50n * E, "pool cash after advance");
  assertEq(st3.total_receivable, 55n * E, "pool receivable after advance");
  assertEq(st3.total_assets, 105n * E, "pool total_assets after advance");
  const bal3 = await balances();
  assertEq(bal3.merchant_usdc, 50n * E, "merchant USDC after advance");
  const offerAfter = await simulateView(cid, "offer", [addr(merchant.publicKey())], admin.publicKey());
  if (offerAfter) throw new Error("offer should be consumed after accept_advance");
  log(`  tx ${advRes.hash} (ledger ${advRes.ledger}); advance id ${advanceId}, merchant USDC ${formatUsdc(bal3.merchant_usdc)}`);
  dep.flow.push({
    step: 3,
    name: "accept_advance",
    label: "Merchant accepts 50 USDC advance",
    contract_fn: "accept_advance",
    caller: "merchant",
    inputs: { merchant: merchant.publicKey(), amount_usdc: "50" },
    tx: advRes.hash,
    ledger: advRes.ledger,
    explorer: explorerTx(advRes.hash),
    result: { advance_id: advanceId.toString(), advance: adv1 },
    pool_state: st3,
    balances: bal3,
  });
  writeJson(DEPLOYMENT_PATH, dep);
  flushLog();

  // 4. Customer sale 10 USDC split atomically
  log("[4/6] Customer buys 10 USDC: 1 USDC to pool, 9 USDC to merchant");
  const payRes = await invoke(
    cid,
    "pay",
    [addr(customer.publicKey()), addr(merchant.publicKey()), amountArg(10)],
    customer,
    "pay",
  );
  const payOut = {
    repaid: BigInt(payRes.value.repaid),
    merchant_amount: BigInt(payRes.value.merchant_amount),
    owed_after: BigInt(payRes.value.owed_after),
  };
  assertEq(payOut.repaid, 1n * E, "pay repaid");
  assertEq(payOut.merchant_amount, 9n * E, "pay merchant_amount");
  assertEq(payOut.owed_after, 54n * E, "pay owed_after");
  const adv2 = await advanceState();
  assertEq(adv2.owed, 54n * E, "advance owed after pay");
  const st4 = await state();
  assertEq(st4.available_liquidity, 51n * E, "pool cash after pay");
  assertEq(st4.total_receivable, 54n * E, "pool receivable after pay");
  assertEq(st4.total_assets, 105n * E, "pool total_assets after pay");
  const bal4 = await balances();
  assertEq(bal4.merchant_usdc, 59n * E, "merchant USDC after sale");
  assertEq(bal4.customer_usdc, 5n * E, "customer USDC after sale");
  log(`  tx ${payRes.hash} (ledger ${payRes.ledger}); repaid ${formatUsdc(payOut.repaid)}, merchant ${formatUsdc(payOut.merchant_amount)}, owed ${formatUsdc(payOut.owed_after)}`);
  dep.flow.push({
    step: 4,
    name: "sale_split",
    label: "Customer pays 10 USDC; atomic split 1 pool / 9 merchant",
    contract_fn: "pay",
    caller: "customer",
    inputs: { customer: customer.publicKey(), merchant: merchant.publicKey(), amount_usdc: "10" },
    tx: payRes.hash,
    ledger: payRes.ledger,
    explorer: explorerTx(payRes.hash),
    result: payOut,
    advance_state: adv2,
    pool_state: st4,
    balances: bal4,
  });
  writeJson(DEPLOYMENT_PATH, dep);
  flushLog();

  // 5. Merchant repays remaining 54 USDC
  log("[5/6] Merchant repays remaining 54 USDC");
  const repayRes = await invoke(
    cid,
    "repay",
    [addr(merchant.publicKey()), amountArg(54)],
    merchant,
    "repay",
  );
  const owedAfter = BigInt(repayRes.value);
  assertEq(owedAfter, 0n, "owed after repay");
  const adv3 = await advanceState();
  assertEq(adv3.owed, 0n, "advance owed after repay");
  const st5 = await state();
  assertEq(st5.available_liquidity, 105n * E, "pool cash after repay");
  assertEq(st5.total_receivable, 0n, "pool receivable after repay");
  assertEq(st5.total_assets, 105n * E, "pool total_assets after repay");
  const bal5 = await balances();
  assertEq(bal5.merchant_usdc, 5n * E, "merchant USDC after repay");
  log(`  tx ${repayRes.hash} (ledger ${repayRes.ledger}); owed_after ${owedAfter}, pool cash ${formatUsdc(st5.available_liquidity)}`);
  dep.flow.push({
    step: 5,
    name: "repay",
    label: "Merchant repays remaining 54 USDC",
    contract_fn: "repay",
    caller: "merchant",
    inputs: { merchant: merchant.publicKey(), amount_usdc: "54" },
    tx: repayRes.hash,
    ledger: repayRes.ledger,
    explorer: explorerTx(repayRes.hash),
    result: { owed_after: owedAfter.toString() },
    advance_state: adv3,
    pool_state: st5,
    balances: bal5,
  });
  writeJson(DEPLOYMENT_PATH, dep);
  flushLog();

  // 6. LP withdraws 100 shares -> 105 USDC
  log("[6/6] LP withdraws 100 shares (expect 105 USDC: 100 principal + 5 fee)");
  const wdRes = await invoke(
    cid,
    "withdraw",
    [addr(lp.publicKey()), amountArg(100)],
    lp,
    "withdraw",
  );
  const withdrawn = BigInt(wdRes.value);
  assertEq(withdrawn, 105n * E, "withdraw amount");
  const st6 = await state();
  assertEq(st6.total_assets, 0n, "total_assets after withdraw");
  assertEq(st6.total_shares, 0n, "total_shares after withdraw");
  assertEq(st6.available_liquidity, 0n, "liquidity after withdraw");
  assertEq(st6.total_receivable, 0n, "receivable after withdraw");
  const sharesAfter = BigInt(
    await simulateView(cid, "shares_of", [addr(lp.publicKey())], admin.publicKey()),
  );
  assertEq(sharesAfter, 0n, "shares_of(lp) after withdraw");
  const bal6 = await balances();
  assertEq(bal6.lp_usdc, 105n * E, "lp USDC after withdraw");
  log(`  tx ${wdRes.hash} (ledger ${wdRes.ledger}); withdrew ${formatUsdc(withdrawn)}; LP USDC ${formatUsdc(bal6.lp_usdc)}`);
  dep.flow.push({
    step: 6,
    name: "lp_withdraw",
    label: "LP withdraws 100 shares for 105 USDC",
    contract_fn: "withdraw",
    caller: "lp",
    inputs: { lp: lp.publicKey(), shares: (100n * E).toString() },
    tx: wdRes.hash,
    ledger: wdRes.ledger,
    explorer: explorerTx(wdRes.hash),
    result: { amount_usdc: withdrawn.toString() },
    pool_state: st6,
    shares_of_lp: sharesAfter,
    balances: bal6,
  });

  dep.final_state = { pool_state: st6, balances: bal6 };
  dep.demo_completed_at = new Date().toISOString();
  writeJson(DEPLOYMENT_PATH, dep);

  log("");
  log("Demo complete. LP 100 -> 105 USDC (+5 fee), merchant +5 USDC net, customer -10 USDC, pool empty.");
  log("Final balances: " + JSON.stringify(plain(bal6)));
  flushLog();
  console.log("\nTx table:");
  for (const s of dep.flow) console.log(`  ${s.step}. ${s.name.padEnd(15)} ${s.tx}  ${s.explorer}`);
}

main().catch((err) => {
  console.error("\nDEMO FAILED:", err?.stack || err);
  process.exit(1);
});
