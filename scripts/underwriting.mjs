// Restock underwriting v1 — transparent score + advance offer + refusal reasons.
// Pure functions (no network / SDK imports) so the same logic is used by the CLI,
// the seed script, the test suite and documented in the README.
//
// Formula (from SELECTION.md §5.3):
//   score (0-100) = 30*min(V30/500, 1) + 25*min(N30/25, 1)
//                 + 25*min(U30/8, 1) + 20*(1 - C)
//   refuse if V30 < 80 USDC, N30 < 3, U30 < 3, or score < 40
//   limit  = min(0.30*V30, 0.15*V90, 0.80*pool_available_liquidity)
//   factor_bps = 10_500 + (100 - score) * 7      (1.05x .. 1.12x)
//   split_bps  =  1_000 + (100 - score) * 5      (10% .. 15% of each sale)
// where V/N/U are 30-day USDC sales volume / payment count / unique payers to
// the merchant account (excluding self-payments) and C is the largest payer's
// share of V30. Horizon cannot be backdated, so seeded sales are compressed
// into one day; v1 does not measure day-to-day consistency (disclosed limit).

export const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
export const DEFAULT_HORIZON_URL = "https://horizon-testnet.stellar.org";

export const THRESHOLDS = {
  minVolume30Usdc: 80,
  minPayments30: 3,
  minPayers30: 3,
  minScore: 40,
  volumeFullUsdc: 500,
  paymentsFull: 25,
  payersFull: 8,
  weightVolume: 30,
  weightPayments: 25,
  weightPayers: 25,
  weightConcentration: 20,
  limitPctOfV30: 0.3,
  limitPctOfV90: 0.15,
  limitPctOfPoolLiquidity: 0.8,
  factorBaseBps: 10_500,
  factorSlopeBps: 7,
  splitBaseBps: 1_000,
  splitSlopeBps: 5,
  offerTtlLedgers: 5_000,
};

const DAY_MS = 86_400_000;

const round = (n, digits = 6) => {
  const f = 10 ** digits;
  return Math.round((n + Number.EPSILON) * f) / f;
};
const floor2 = (n) => Math.floor((n + 1e-9) * 100) / 100;
const usd = (n) =>
  Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function usdcToUnits(n) {
  return BigInt(Math.round(Number(n) * 1e7));
}

export function unitsToUsdc(units) {
  return Number(BigInt(units ?? 0)) / 1e7;
}

// --- Horizon payment history ------------------------------------------------

const emptyBucket = () => ({ volume: 0, count: 0, payers: new Map() });

function addToBucket(bucket, payment) {
  bucket.volume += payment.amount;
  bucket.count += 1;
  bucket.payers.set(payment.from, (bucket.payers.get(payment.from) || 0) + payment.amount);
}

function bucketSummary(bucket, sales) {
  const payers = [...bucket.payers.entries()]
    .map(([address, amount]) => ({
      address,
      amount_usdc: round(amount, 2),
      count: sales.filter((s) => s.from === address).length,
      share_pct: bucket.volume > 0 ? round((amount / bucket.volume) * 100, 2) : 0,
    }))
    .sort((a, b) => b.amount_usdc - a.amount_usdc);
  const largest = payers[0] || null;
  return {
    volume_usdc: round(bucket.volume, 2),
    count: bucket.count,
    unique_payers: payers.length,
    payers,
    largest_payer: largest
      ? {
          address: largest.address,
          amount_usdc: largest.amount_usdc,
          share_pct: largest.share_pct,
          share: bucket.volume > 0 ? largest.amount_usdc === 0 ? 0 : bucket.payers.get(largest.address) / bucket.volume : 0,
        }
      : null,
  };
}

/**
 * Normalise raw Horizon payment records into USDC sales to `merchant`.
 * Keeps classic `payment` operations in Circle testnet USDC where `to` is the
 * merchant and `from` is a different account (self-payments excluded).
 */
export function normalizeHorizonPayments(records, merchant) {
  const out = [];
  for (const r of records || []) {
    if (r.type !== "payment") continue;
    if (r.asset_type !== "credit_alphanum4") continue;
    if (r.asset_code !== "USDC" || r.asset_issuer !== USDC_ISSUER) continue;
    if (r.to !== merchant) continue;
    if (r.from === merchant) continue;
    const amount = Number(r.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    out.push({
      from: r.from,
      to: r.to,
      amount,
      created_at: r.created_at,
      tx: r.transaction_hash,
      ledger: r.ledger_attr ? Number(r.ledger_attr) : undefined,
      source: "horizon",
    });
  }
  return out;
}

/** Pull all USDC sales payments to a merchant account from Horizon. */
export async function fetchMerchantSales(merchant, opts = {}) {
  const horizonUrl = opts.horizonUrl || DEFAULT_HORIZON_URL;
  const maxPages = opts.maxPages || 20;
  let url = `${horizonUrl}/accounts/${encodeURIComponent(merchant)}/payments?order=asc&limit=200`;
  const all = [];
  let pages = 0;
  let accountFound = true;
  while (url && pages < maxPages) {
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (res.status === 404) {
      accountFound = false;
      break;
    }
    if (!res.ok) throw new Error(`Horizon payments ${res.status} for ${merchant}`);
    const body = await res.json();
    const records = body?._embedded?.records || [];
    all.push(...normalizeHorizonPayments(records, merchant));
    url = body?._links?.next?.href || null;
    pages += 1;
  }
  return { payments: all, pages, account_found: accountFound };
}

/** Aggregate normalized sales into 30-day and 90-day underwriting windows. */
export function aggregateSales(payments, now = new Date()) {
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const cutoff30 = nowMs - 30 * DAY_MS;
  const cutoff90 = nowMs - 90 * DAY_MS;
  const b30 = emptyBucket();
  const b90 = emptyBucket();
  const sales30 = [];
  const sales90 = [];
  for (const p of payments) {
    const t = new Date(p.created_at).getTime();
    if (!Number.isFinite(t)) continue;
    if (t >= cutoff90 && t <= nowMs) {
      addToBucket(b90, p);
      sales90.push(p);
    }
    if (t >= cutoff30 && t <= nowMs) {
      addToBucket(b30, p);
      sales30.push(p);
    }
  }
  const s30 = bucketSummary(b30, sales30);
  const s90 = bucketSummary(b90, sales90);
  // If there is no 30-day volume, treat concentration as maximal so an empty
  // merchant does not receive the 20-point "well diversified" bonus.
  if (s30.volume_usdc === 0) {
    s30.largest_payer = { address: null, amount_usdc: 0, share_pct: 0, share: 1 };
  }
  const normalized30 = sales30
    .map((s) => ({
      created_at: s.created_at,
      payer: s.from,
      amount_usdc: round(s.amount, 7),
      tx: s.tx,
      ledger: s.ledger,
    }))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const normalized90 = sales90
    .map((s) => ({
      created_at: s.created_at,
      payer: s.from,
      amount_usdc: round(s.amount, 7),
      tx: s.tx,
    }))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return {
    window_days: 30,
    now: new Date(nowMs).toISOString(),
    volume30_usdc: s30.volume_usdc,
    count30: s30.count,
    unique_payers30: s30.unique_payers,
    largest_payer30: {
      address: s30.largest_payer?.address ?? null,
      amount_usdc: s30.largest_payer?.amount_usdc ?? 0,
      share_pct: s30.largest_payer?.share_pct ?? 0,
    },
    concentration_share: s30.largest_payer?.share ?? 1,
    payers30: s30.payers,
    sales30: normalized30,
    volume90_usdc: s90.volume_usdc,
    count90: s90.count,
    unique_payers90: s90.unique_payers,
    payers90: s90.payers,
    sales90: normalized90,
    payments_all: payments.length,
  };
}

// --- Score + offer ----------------------------------------------------------

export function scoreMerchant(metrics) {
  const t = THRESHOLDS;
  const v = Math.max(0, metrics.volume30_usdc || 0);
  const n = Math.max(0, metrics.count30 || 0);
  const u = Math.max(0, metrics.unique_payers30 || 0);
  const c = Math.min(1, Math.max(0, metrics.concentration_share ?? 1));

  const volumePoints = t.weightVolume * Math.min(v / t.volumeFullUsdc, 1);
  const paymentPoints = t.weightPayments * Math.min(n / t.paymentsFull, 1);
  const payerPoints = t.weightPayers * Math.min(u / t.payersFull, 1);
  const concentrationPoints = t.weightConcentration * (1 - c);
  const raw = Math.max(0, Math.min(100, volumePoints + paymentPoints + payerPoints + concentrationPoints));
  const value = Math.round(raw);

  const breakdown = [
    {
      key: "volume",
      label: "30-day USDC sales volume",
      points: round(volumePoints, 1),
      max: t.weightVolume,
      detail: `${usd(v)} USDC vs ${t.volumeFullUsdc} USDC full score`,
    },
    {
      key: "payments",
      label: "30-day payment count",
      points: round(paymentPoints, 1),
      max: t.weightPayments,
      detail: `${n} payment(s) vs ${t.paymentsFull} full score`,
    },
    {
      key: "payers",
      label: "Unique paying customers",
      points: round(payerPoints, 1),
      max: t.weightPayers,
      detail: `${u} payer(s) vs ${t.payersFull} full score`,
    },
    {
      key: "concentration",
      label: "Payer concentration",
      points: round(concentrationPoints, 1),
      max: t.weightConcentration,
      detail: `largest payer is ${round(c * 100, 1)}% of 30-day volume`,
    },
  ];

  return { raw: round(raw, 2), value, max: 100, breakdown };
}

/**
 * Compute the offer and refusal reasons.
 * `pool` = { total_assets, total_shares, available_liquidity, total_receivable,
 *            utilization_bps, max_utilization_bps } in base units, or:
 *   undefined -> pool state unknown -> conservative refusal POOL_STATE_UNAVAILABLE
 *   null      -> explicitly pool-agnostic (underwriting-only)
 */
export function computeOffer({ metrics, pool, expiresLedger = null, now = new Date() }) {
  const t = THRESHOLDS;
  const score = scoreMerchant(metrics);
  const reasons = [];

  if (metrics.volume30_usdc < t.minVolume30Usdc) {
    reasons.push({
      code: "INSUFFICIENT_HISTORY",
      message: `30-day USDC sales volume is ${usd(metrics.volume30_usdc)} USDC; minimum is ${usd(t.minVolume30Usdc)} USDC.`,
    });
  }
  if (metrics.count30 < t.minPayments30) {
    reasons.push({
      code: "INSUFFICIENT_HISTORY",
      message: `Only ${metrics.count30} USDC sale payment(s) in the last 30 days; minimum is ${t.minPayments30}.`,
    });
  }
  if (metrics.unique_payers30 < t.minPayers30) {
    reasons.push({
      code: "INSUFFICIENT_HISTORY",
      message: `Only ${metrics.unique_payers30} unique paying customer(s) in the last 30 days; minimum is ${t.minPayers30}.`,
    });
  }
  if (score.raw < t.minScore) {
    reasons.push({
      code: "LOW_SCORE",
      message: `Underwriting score ${score.raw}/100 (rounded ${score.value}) is below the ${t.minScore} minimum.`,
    });
  }

  const v30Limit = t.limitPctOfV30 * metrics.volume30_usdc;
  const v90Limit = t.limitPctOfV90 * metrics.volume90_usdc;
  const merchantLimit = Math.min(v30Limit, v90Limit);
  let poolLimit = null;
  let limit = merchantLimit;
  let poolSummary = null;

  if (pool === undefined) {
    reasons.push({
      code: "POOL_STATE_UNAVAILABLE",
      message: "Could not read pool liquidity from Soroban RPC; refusing until utilization is known.",
    });
  } else if (pool !== null) {
    const available = unitsToUsdc(pool.available_liquidity);
    const totalAssets = unitsToUsdc(pool.total_assets);
    const receivable = unitsToUsdc(pool.total_receivable);
    const utilBps = Number(pool.utilization_bps);
    const maxUtilBps = Number(pool.max_utilization_bps);
    poolSummary = {
      total_assets_usdc: round(totalAssets, 7),
      available_liquidity_usdc: round(available, 7),
      total_receivable_usdc: round(receivable, 7),
      utilization_bps: utilBps,
      max_utilization_bps: maxUtilBps,
      utilization_pct: round(utilBps / 100, 2),
      max_utilization_pct: round(maxUtilBps / 100, 2),
    };
    poolLimit = t.limitPctOfPoolLiquidity * available;
    limit = Math.min(limit, poolLimit);
    if (available <= 0) {
      reasons.push({
        code: "POOL_LIQUIDITY",
        message: "The LP pool has no available liquidity to fund an advance.",
      });
    } else if (utilBps >= maxUtilBps) {
      reasons.push({
        code: "OVER_UTILIZATION",
        message: `Pool utilization is ${round(utilBps / 100, 1)}%, at or above the ${round(maxUtilBps / 100, 1)}% cap.`,
      });
    }
  }

  const limitUsdc = floor2(Math.max(0, limit));
  if (poolLimit !== null && poolLimit < merchantLimit && limitUsdc < 1) {
    reasons.push({
      code: "POOL_LIQUIDITY",
      message: `Pool liquidity caps the offer at ${usd(limitUsdc)} USDC, below the 1.00 USDC minimum.`,
    });
  }

  const scoreInt = Math.max(0, Math.min(100, score.value));
  const factorBps = Math.max(
    t.factorBaseBps,
    Math.min(11_200, t.factorBaseBps + (100 - scoreInt) * t.factorSlopeBps),
  );
  const splitBps = Math.max(1_000, Math.min(2_000, t.splitBaseBps + (100 - scoreInt) * t.splitSlopeBps));

  const binding =
    poolLimit !== null && poolLimit <= merchantLimit
      ? "pool liquidity (0.80 × available)"
      : v90Limit <= v30Limit
        ? "90-day volume (0.15 × V90)"
        : "30-day volume (0.30 × V30)";

  const offer = {
    limit_usdc: limitUsdc,
    limit_units: usdcToUnits(limitUsdc).toString(),
    factor_bps: factorBps,
    fee_bps: factorBps - 10_000,
    factor_x: round(factorBps / 10_000, 4),
    split_bps: splitBps,
    split_pct: round(splitBps / 100, 2),
    score: scoreInt,
    expires_ledger: expiresLedger,
  };

  return {
    decision: reasons.length === 0 ? "APPROVED" : "REFUSED",
    score,
    offer,
    limit_breakdown: {
      thirty_pct_v30_usdc: floor2(v30Limit),
      fifteen_pct_v90_usdc: floor2(v90Limit),
      eighty_pct_pool_usdc: poolLimit === null ? null : floor2(poolLimit),
      merchant_limit_usdc: floor2(merchantLimit),
      binding,
    },
    pool: poolSummary,
    refusal_reasons: reasons,
    generated_at: (now instanceof Date ? now : new Date(now)).toISOString(),
  };
}

/** Full underwriting decision from already-fetched payments + pool state. */
export function underwriteFromPayments({ merchant, payments, pool, expiresLedger = null, now = new Date() }) {
  const metrics = aggregateSales(payments, now);
  const result = computeOffer({ metrics, pool, expiresLedger, now });
  return {
    tool: "restock-underwrite/1",
    version: "v1",
    network: "testnet",
    merchant,
    ...result,
    metrics: {
      volume30_usdc: metrics.volume30_usdc,
      count30: metrics.count30,
      unique_payers30: metrics.unique_payers30,
      largest_payer30: metrics.largest_payer30,
      volume90_usdc: metrics.volume90_usdc,
      count90: metrics.count90,
      unique_payers90: metrics.unique_payers90,
      payers30: metrics.payers30,
      sales30: metrics.sales30,
      sales90_count: metrics.sales90.length,
      horizon_payments_total: metrics.payments_all,
      window_days: 30,
      as_of: metrics.now,
    },
    thresholds: THRESHOLDS,
    formula:
      "score = 30*min(V30/500,1) + 25*min(N30/25,1) + 25*min(U30/8,1) + 20*(1-C); " +
      "limit = min(0.30*V30, 0.15*V90, 0.80*pool_liquidity); " +
      "factor_bps = 10500 + (100-score)*7; split_bps = 1000 + (100-score)*5",
    assumptions: [
      "Only classic Horizon USDC payments to the merchant (Circle testnet USDC, self-payments excluded) are counted as sales.",
      "Seeded testnet sales share one day; Horizon cannot be backdated, so v1 does not score day-to-day consistency (production adds a 90-day consistency term).",
      "Largest-payer concentration with zero 30-day volume is treated as 100% (no diversification credit).",
      "The offer is recomputed from public data; the admin sets the resulting terms on-chain with set_offer.",
    ],
  };
}

export async function underwriteMerchant({ merchant, pool, horizonUrl, expiresLedger, now = new Date(), maxPages }) {
  const { payments, account_found, pages } = await fetchMerchantSales(merchant, { horizonUrl, maxPages });
  const report = underwriteFromPayments({ merchant, payments, pool, expiresLedger, now });
  report.account_found = account_found;
  report.horizon_pages = pages;
  return report;
}

// --- Human-readable report --------------------------------------------------

export function renderUnderwritingText(r) {
  const lines = [];
  const title = r.decision === "APPROVED" ? "APPROVED" : "REFUSED";
  lines.push("Restock underwriting — v1 transparent merchant score");
  lines.push(`merchant:   ${r.merchant}`);
  lines.push(`generated:  ${r.generated_at}`);
  lines.push(`decision:   ${title}`);
  lines.push("");
  lines.push(`Score: ${r.score.raw.toFixed(1)} / 100  (on-chain offer score: ${r.score.value})`);
  for (const b of r.score.breakdown) {
    lines.push(
      `  ${String(b.points).padStart(5)} / ${String(b.max).padEnd(2)}  ${b.label} — ${b.detail}`,
    );
  }
  lines.push("");
  lines.push("30-day sales history (Horizon /accounts/{merchant}/payments, USDC only, self-payments excluded)");
  lines.push(`  volume V30:       ${usd(r.metrics.volume30_usdc)} USDC`);
  lines.push(`  payments N30:     ${r.metrics.count30}`);
  lines.push(`  unique payers U30:${r.metrics.unique_payers30}`);
  lines.push(
    `  largest payer C:  ${
      r.metrics.largest_payer30?.address
        ? `${r.metrics.largest_payer30.address} — ${usd(r.metrics.largest_payer30.amount_usdc)} USDC (${r.metrics.largest_payer30.share_pct.toFixed(1)}% of V30)`
        : "n/a"
    }`,
  );
  lines.push(`  volume V90:       ${usd(r.metrics.volume90_usdc)} USDC (${r.metrics.count90} payments)`);
  lines.push("");
  lines.push("Offer");
  lines.push(`  limit:            ${usd(r.offer.limit_usdc)} USDC  [${r.limit_breakdown.binding}]`);
  lines.push(
    `    0.30*V30 = ${usd(r.limit_breakdown.thirty_pct_v30_usdc)}, 0.15*V90 = ${usd(r.limit_breakdown.fifteen_pct_v90_usdc)}, 0.80*pool = ${
      r.limit_breakdown.eighty_pct_pool_usdc === null ? "n/a" : usd(r.limit_breakdown.eighty_pct_pool_usdc)
    }`,
  );
  lines.push(
    `  factor:           ${r.offer.factor_bps} bps (${r.offer.factor_x.toFixed(4)}x; total fee ${(r.offer.fee_bps / 100).toFixed(2)}%)`,
  );
  lines.push(`  repayment split:  ${r.offer.split_bps} bps (${r.offer.split_pct.toFixed(2)}% of every sale)`);
  lines.push(`  score:            ${r.offer.score}`);
  lines.push(`  expires_ledger:   ${r.offer.expires_ledger ?? "n/a"}`);
  if (r.pool) {
    lines.push(
      `  pool:             TVL ${usd(r.pool.total_assets_usdc)} USDC, available ${usd(r.pool.available_liquidity_usdc)}, receivable ${usd(r.pool.total_receivable_usdc)}, utilization ${r.pool.utilization_pct.toFixed(1)}% / ${r.pool.max_utilization_pct.toFixed(1)}% max`,
    );
  } else {
    lines.push("  pool:             n/a (pool-agnostic run)");
  }
  lines.push("");
  if (r.refusal_reasons.length === 0) {
    lines.push("Refusal reasons: none");
  } else {
    lines.push("Refusal reasons:");
    for (const reason of r.refusal_reasons) {
      lines.push(`  - [${reason.code}] ${reason.message}`);
    }
  }
  lines.push("");
  lines.push(`Formula: ${r.formula}`);
  return lines.join("\n") + "\n";
}
