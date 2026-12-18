// Underwriting unit tests — run with `node --test scripts/underwriting.test.mjs`.
import test from "node:test";
import assert from "node:assert/strict";
import {
  aggregateSales,
  computeOffer,
  normalizeHorizonPayments,
  scoreMerchant,
  THRESHOLDS,
  USDC_ISSUER,
  usdcToUnits,
  underwriteFromPayments,
  renderUnderwritingText,
} from "./underwriting.mjs";

const NOW = new Date("2026-12-18T06:00:00Z");
const MERCHANT = "GAGZMASJRHO52J4QMOTMC57THQTVB6HMNFDFQE5FU7COFJMTZB7XEFSK";

function sale(i, amount, payer = `GPAYER${String(i).padStart(4, "0")}`, daysAgo = 0) {
  return {
    type: "payment",
    asset_type: "credit_alphanum4",
    asset_code: "USDC",
    asset_issuer: USDC_ISSUER,
    from: payer,
    to: MERCHANT,
    amount: amount.toFixed(7),
    created_at: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString(),
    transaction_hash: `tx${i}`,
  };
}

function poolState(overrides = {}) {
  const liquidity = usdcToUnits(overrides.liquidity ?? 100);
  const receivable = usdcToUnits(overrides.receivable ?? 0);
  const totalAssets = liquidity + receivable;
  const utilization = totalAssets > 0n ? Number((receivable * 10_000n) / totalAssets) : 0;
  return {
    total_assets: totalAssets,
    total_shares: usdcToUnits(100),
    available_liquidity: liquidity,
    total_receivable: receivable,
    utilization_bps: overrides.utilization_bps ?? utilization,
    max_utilization_bps: overrides.max_utilization_bps ?? 8000,
  };
}

const PAYERS = Array.from({ length: 9 }, (_, i) => `GPAYER${String(i + 1).padStart(4, "0")}`);
const PLAN = [
  [0, 16], [1, 18], [2, 20], [3, 22], [4, 25], [5, 28], [6, 30], [7, 24], [8, 14],
  [0, 14], [1, 16], [2, 15], [3, 18], [4, 20], [5, 20], [6, 20], [7, 16], [8, 13],
  [0, 12], [1, 14], [2, 12], [3, 14], [4, 15], [5, 12],
  [0, 10], [1, 12], [2, 10],
];
const seededRecords = PLAN.map(([p, amt], i) => sale(i, amt, PAYERS[p]));

test("filters only incoming Circle USDC payment ops, excluding self-payments", () => {
  const records = [
    sale(1, 10, PAYERS[0]),
    sale(2, 99, MERCHANT), // self-payment
    { ...sale(3, 50, PAYERS[1]), asset_code: "EURC" },
    { ...sale(4, 50, PAYERS[1]), asset_issuer: "GOTHER" },
    { ...sale(5, 50, PAYERS[1]), type: "invoke_host_function" },
    { ...sale(6, 50, PAYERS[1]), to: "GSOMEONEELSE" },
  ];
  const out = normalizeHorizonPayments(records, MERCHANT);
  assert.equal(out.length, 1);
  assert.equal(out[0].amount, 10);
});

test("aggregates 30/90 day windows and concentration", () => {
  const records = [
    ...seededRecords,
    sale(100, 30, PAYERS[0], 45), // only 90-day window
    sale(101, 999, PAYERS[1], 120), // outside both windows
  ];
  const payments = normalizeHorizonPayments(records, MERCHANT);
  const m = aggregateSales(payments, NOW);
  assert.equal(m.count30, 27);
  assert.equal(m.volume30_usdc, 460);
  assert.equal(m.unique_payers30, 9);
  assert.equal(m.volume90_usdc, 490);
  assert.equal(m.count90, 28);
  assert.equal(m.largest_payer30.amount_usdc, 60);
  assert.equal(m.largest_payer30.share_pct, 13.04);
  assert.equal(m.sales30.length, 27);
});

test("score matches documented formula for seeded history", () => {
  const m = aggregateSales(normalizeHorizonPayments(seededRecords, MERCHANT), NOW);
  const s = scoreMerchant(m);
  // 27.6 + 25 + 25 + 17.39 = 94.99
  assert.equal(s.raw, 94.99);
  assert.equal(s.value, 95);
  assert.equal(s.breakdown.length, 4);
});

test("approved offer matches on-chain parameters and pool cap", () => {
  const m = aggregateSales(normalizeHorizonPayments(seededRecords, MERCHANT), NOW);
  const res = computeOffer({ metrics: m, pool: poolState({ liquidity: 100 }), expiresLedger: 123456, now: NOW });
  assert.equal(res.decision, "APPROVED");
  assert.equal(res.refusal_reasons.length, 0);
  assert.equal(res.offer.score, 95);
  assert.equal(res.offer.limit_usdc, 69); // min(138, 69, 80)
  assert.equal(res.offer.factor_bps, 10535);
  assert.equal(res.offer.split_bps, 1025);
  assert.equal(res.offer.expires_ledger, 123456);
  assert.equal(res.limit_breakdown.binding, "90-day volume (0.15 × V90)");
});

test("pool liquidity caps the offer", () => {
  const m = aggregateSales(normalizeHorizonPayments(seededRecords, MERCHANT), NOW);
  const res = computeOffer({ metrics: m, pool: poolState({ liquidity: 20 }), expiresLedger: 1, now: NOW });
  assert.equal(res.decision, "APPROVED");
  assert.equal(res.offer.limit_usdc, 16); // 0.8 * 20
  assert.equal(res.limit_breakdown.binding, "pool liquidity (0.80 × available)");
});

test("refuses insufficient history with explicit reasons", () => {
  const records = [sale(1, 12, PAYERS[0]), sale(2, 13, PAYERS[0])];
  const m = aggregateSales(normalizeHorizonPayments(records, MERCHANT), NOW);
  const res = computeOffer({ metrics: m, pool: poolState({ liquidity: 100 }), now: NOW });
  assert.equal(res.decision, "REFUSED");
  const codes = res.refusal_reasons.map((r) => r.code);
  assert.ok(codes.includes("INSUFFICIENT_HISTORY"));
  assert.ok(codes.includes("LOW_SCORE"));
  const messages = res.refusal_reasons.map((r) => r.message).join(" ");
  assert.match(messages, /volume/i);
  assert.match(messages, /unique paying customer/i);
  assert.match(messages, /below the 40 minimum/i);
});

test("refuses over-utilized pool even for a strong merchant", () => {
  const m = aggregateSales(normalizeHorizonPayments(seededRecords, MERCHANT), NOW);
  const res = computeOffer({
    metrics: m,
    pool: poolState({ liquidity: 10, receivable: 90, max_utilization_bps: 8000 }),
    now: NOW,
  });
  assert.equal(res.decision, "REFUSED");
  const reason = res.refusal_reasons.find((r) => r.code === "OVER_UTILIZATION");
  assert.ok(reason);
  assert.match(reason.message, /above the 80% cap/);
});

test("refuses when pool has no liquidity or pool state is unknown", () => {
  const m = aggregateSales(normalizeHorizonPayments(seededRecords, MERCHANT), NOW);
  const empty = computeOffer({ metrics: m, pool: poolState({ liquidity: 0 }), now: NOW });
  assert.equal(empty.decision, "REFUSED");
  assert.ok(empty.refusal_reasons.some((r) => r.code === "POOL_LIQUIDITY"));

  const unknown = computeOffer({ metrics: m, pool: undefined, now: NOW });
  assert.equal(unknown.decision, "REFUSED");
  assert.ok(unknown.refusal_reasons.some((r) => r.code === "POOL_STATE_UNAVAILABLE"));
});

test("refusal for thin history reports low score", () => {
  const records = [sale(1, 20, PAYERS[0]), sale(2, 20, PAYERS[1]), sale(3, 20, PAYERS[2])];
  const m = aggregateSales(normalizeHorizonPayments(records, MERCHANT), NOW);
  const s = scoreMerchant(m);
  assert.ok(s.raw < THRESHOLDS.minScore);
  const res = computeOffer({ metrics: m, pool: poolState(), now: NOW });
  assert.equal(res.decision, "REFUSED");
  assert.ok(res.refusal_reasons.some((r) => r.code === "LOW_SCORE"));
});

test("empty merchant scores 0 and is refused", () => {
  const m = aggregateSales([], NOW);
  const s = scoreMerchant(m);
  assert.equal(s.raw, 0);
  const res = computeOffer({ metrics: m, pool: poolState({ liquidity: 0 }), now: NOW });
  assert.equal(res.decision, "REFUSED");
  assert.equal(res.offer.limit_usdc, 0);
});

test("report renders human-readable text and JSON-safe numbers", () => {
  const report = underwriteFromPayments({
    merchant: MERCHANT,
    payments: normalizeHorizonPayments(seededRecords, MERCHANT),
    pool: poolState({ liquidity: 100 }),
    expiresLedger: 999,
    now: NOW,
  });
  assert.equal(report.decision, "APPROVED");
  const text = renderUnderwritingText(report);
  assert.match(text, /decision:   APPROVED/);
  assert.match(text, /Score: 95\.0 \/ 100/);
  assert.match(text, /limit:\s+69\.00 USDC/);
  assert.match(text, /Refusal reasons: none/);
  const json = JSON.stringify(report);
  assert.equal(json.includes("NaN"), false);
});
