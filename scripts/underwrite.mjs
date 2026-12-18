#!/usr/bin/env node
// Restock underwriting CLI. Reads a merchant's public Stellar testnet USDC
// sales history from Horizon, reads live pool liquidity from the deployed
// RestockPool, and prints a transparent score + advance offer + refusal
// reasons. Writes JSON + human-readable output under deploy/.
//
// Usage:
//   node scripts/underwrite.mjs [--merchant G...] [--out-prefix deploy/underwrite]
//                              [--json] [--no-pool] [--horizon URL]
import fs from "node:fs";
import path from "node:path";
import {
  DEPLOYMENT_PATH,
  HORIZON_URL,
  ROOT,
  readJson,
  server,
  simulateView,
  writeJson,
} from "./lib.mjs";
import {
  renderUnderwritingText,
  underwriteMerchant,
  DEFAULT_HORIZON_URL,
} from "./underwriting.mjs";

function parseArgs(argv) {
  const args = {
    merchant: null,
    outPrefix: "deploy/underwrite",
    json: false,
    noPool: false,
    horizonUrl: process.env.HORIZON_URL || DEFAULT_HORIZON_URL || HORIZON_URL,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--merchant" || a === "-m") args.merchant = argv[++i];
    else if (a === "--out-prefix" || a === "-o") args.outPrefix = argv[++i];
    else if (a === "--json") args.json = true;
    else if (a === "--no-pool") args.noPool = true;
    else if (a === "--horizon") args.horizonUrl = argv[++i];
    else if (a === "--help" || a === "-h") {
      console.log(
        "Usage: node scripts/underwrite.mjs [--merchant G...] [--out-prefix deploy/underwrite] [--json] [--no-pool] [--horizon URL]",
      );
      process.exit(0);
    } else if (!args.merchant && a.startsWith("G")) {
      args.merchant = a;
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dep = readJson(DEPLOYMENT_PATH);
  const merchant =
    args.merchant ||
    process.env.MERCHANT ||
    dep.accounts?.merchant?.public_key;
  if (!merchant) throw new Error("No merchant address: pass --merchant G... or set MERCHANT");
  const contractId = dep.contract?.contract_id;
  const adminPub = dep.accounts?.admin?.public_key;

  // Live pool state from the deployed RestockPool.
  let pool;
  let poolError = null;
  if (args.noPool) {
    pool = null;
  } else if (!contractId || !adminPub) {
    pool = undefined;
  } else {
    try {
      const st = await simulateView(contractId, "pool_state", [], adminPub);
      pool = {
        total_assets: BigInt(st.total_assets),
        total_shares: BigInt(st.total_shares),
        available_liquidity: BigInt(st.available_liquidity),
        total_receivable: BigInt(st.total_receivable),
        utilization_bps: Number(st.utilization_bps),
        max_utilization_bps: Number(st.max_utilization_bps),
      };
    } catch (err) {
      poolError = String(err?.message || err);
      pool = undefined;
    }
  }

  let expiresLedger = null;
  if (!args.noPool) {
    try {
      const latest = await server.getLatestLedger();
      expiresLedger = latest.sequence + 5_000;
    } catch {
      expiresLedger = null;
    }
  }

  const report = await underwriteMerchant({
    merchant,
    pool,
    horizonUrl: args.horizonUrl,
    expiresLedger,
  });
  report.contract = contractId
    ? { contract_id: contractId, explorer: dep.contract?.explorer || null }
    : null;
  report.pool_source = args.noPool ? "disabled" : poolError ? `error: ${poolError}` : "soroban-rpc";
  if (poolError) report.pool_error = poolError;

  const outPrefix = path.isAbsolute(args.outPrefix)
    ? args.outPrefix
    : path.join(ROOT, args.outPrefix);
  fs.mkdirSync(path.dirname(outPrefix), { recursive: true });
  writeJson(`${outPrefix}.json`, report);
  const text = renderUnderwritingText(report);
  fs.writeFileSync(`${outPrefix}.txt`, text);

  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    process.stdout.write(text);
    console.log(`\nWrote ${path.relative(ROOT, outPrefix)}.txt and ${path.relative(ROOT, outPrefix)}.json`);
  }
}

main().catch((err) => {
  console.error("UNDERWRITE FAILED:", err?.stack || err);
  process.exit(1);
});
