#!/usr/bin/env node
// Restock verification orchestrator (`npm run verify`):
//   1. Re-runs scripts/verify-p1.mjs (wasm hash, all P1 txs, live pool invariants).
//   2. Checks P2: all P2 flow txs + 27 seeded sales on Horizon, live Soroban pool
//      state, recomputes underwriting from Horizon and compares it to the offer
//      that was actually set on-chain.
//   3. Runs the underwriting unit tests.
//   4. App smoke: curls /, /merchant, /lender, /judge, /proof and checks markers.
// Writes deploy/verify.txt (human log), deploy/verify-summary.json and exits
// non-zero on any failure.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  DEPLOYMENT_PATH,
  HORIZON_URL,
  addr,
  readJson,
  simulateView,
  usdcBalance,
  writeJson,
} from "./lib.mjs";
import {
  fetchMerchantSales,
  underwriteFromPayments,
} from "./underwriting.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lines = [];
const checks = [];
let failures = 0;

function log(msg = "") {
  console.log(msg);
  lines.push(msg);
}

function check(label, ok, detail = "") {
  checks.push({ label, ok: Boolean(ok), detail: String(detail) });
  if (!ok) failures += 1;
  log(`[${ok ? "PASS" : "FAIL"}] ${label}${detail ? `  ${detail}` : ""}`);
  return Boolean(ok);
}

async function getTx(hash) {
  try {
    const res = await fetch(`${HORIZON_URL}/transactions/${hash}`);
    if (!res.ok) return { found: false, successful: false, status: res.status };
    const tx = await res.json();
    return { found: true, successful: tx.successful === true, ledger: tx.ledger };
  } catch (err) {
    return { found: false, successful: false, error: String(err?.message || err) };
  }
}

async function main() {
  const dep = readJson(DEPLOYMENT_PATH);
  const cid = dep.contract.contract_id;
  const adminPub = dep.accounts.admin.public_key;
  const merchantPub = dep.accounts.merchant.public_key;
  const lpPub = dep.accounts.lp.public_key;
  const p2 = dep.p2;

  log(`Restock verification — ${new Date().toISOString()}`);
  log(`contract ${cid}`);
  log("");

  // --- 1. P1 -------------------------------------------------------------
  log("== 1. P1 on-chain verification (scripts/verify-p1.mjs) ==");
  const p1Run = spawnSync(process.execPath, [path.join(ROOT, "scripts", "verify-p1.mjs")], {
    cwd: ROOT,
    encoding: "utf8",
  });
  const p1Out = `${p1Run.stdout || ""}${p1Run.stderr || ""}`.trim();
  for (const line of p1Out.split("\n")) log(line);
  const p1Pass = (p1Out.match(/^\[PASS\]/gm) || []).length;
  const p1Fail = (p1Out.match(/^\[FAIL\]/gm) || []).length;
  const p1Ok = p1Run.status === 0;
  const p1Rows = p1Pass + p1Fail || 1;
  if (!p1Ok) {
    checks.push({
      label: "P1 verification (scripts/verify-p1.mjs)",
      ok: false,
      detail: `${p1Pass} pass, ${p1Fail} fail`,
    });
  }
  log("");

  if (!p2) throw new Error("No P2 data in deployments/testnet.json — run npm run seed first");

  // --- 2. P2 -------------------------------------------------------------
  log("== 2. P2 on-chain verification ==");

  // 2a. P2 flow txs successful
  let p2ok = 0;
  const p2bad = [];
  for (const s of p2.flow || []) {
    const info = await getTx(s.tx);
    if (info.found && info.successful) p2ok += 1;
    else p2bad.push(`${s.name}:${s.tx.slice(0, 12)}`);
  }
  check(
    "all P2 flow transactions successful on Horizon",
    p2ok === (p2.flow || []).length && p2ok > 0,
    `${p2ok}/${(p2.flow || []).length}${p2bad.length ? ` failed ${p2bad.join(",")}` : ""}`,
  );

  // 2b. Seeded sales successful
  let salesOk = 0;
  const salesBad = [];
  for (const s of p2.sales || []) {
    const info = await getTx(s.tx);
    if (info.found && info.successful) salesOk += 1;
    else salesBad.push(s.tx.slice(0, 10));
  }
  check(
    "all seeded sales transactions successful on Horizon",
    salesOk === (p2.sales || []).length && salesOk >= 25,
    `${salesOk}/${(p2.sales || []).length}${salesBad.length ? ` failed ${salesBad.slice(0, 3).join(",")}` : ""}`,
  );

  // 2c. Underwriting recompute from live Horizon == recorded output == on-chain offer
  try {
    const setOfferFlow = (p2.flow || []).find((f) => f.name === "set_offer");
    const offerAtSet = setOfferFlow?.pool_state;
    const recorded = p2.underwriting;
    const { payments } = await fetchMerchantSales(merchantPub, { horizonUrl: HORIZON_URL });
    const recomputed = underwriteFromPayments({
      merchant: merchantPub,
      payments,
      pool: {
        total_assets: BigInt(offerAtSet.total_assets),
        total_shares: BigInt(offerAtSet.total_shares),
        available_liquidity: BigInt(offerAtSet.available_liquidity),
        total_receivable: BigInt(offerAtSet.total_receivable),
        utilization_bps: Number(offerAtSet.utilization_bps),
        max_utilization_bps: Number(offerAtSet.max_utilization_bps),
      },
      expiresLedger: recorded.offer.expires_ledger,
    });
    const sameScore =
      recomputed.score.value === recorded.score.value &&
      recomputed.score.raw === recorded.score.raw;
    const sameOffer =
      recomputed.offer.limit_usdc === recorded.offer.limit_usdc &&
      recomputed.offer.factor_bps === recorded.offer.factor_bps &&
      recomputed.offer.split_bps === recorded.offer.split_bps &&
      recomputed.offer.score === recorded.offer.score;
    const onchain = setOfferFlow?.result?.offer;
    const sameOnchain =
      onchain &&
      BigInt(onchain.limit) === BigInt(recorded.offer.limit_units) &&
      Number(onchain.factor_bps) === recorded.offer.factor_bps &&
      Number(onchain.split_bps) === recorded.offer.split_bps &&
      Number(onchain.score) === recorded.offer.score;
    check(
      "underwriting recomputed from Horizon matches recorded offer and on-chain set_offer",
      recomputed.decision === "APPROVED" && sameScore && sameOffer && sameOnchain,
      `score ${recomputed.score.raw}→${recomputed.score.value}, limit ${recomputed.offer.limit_usdc}, factor ${recomputed.offer.factor_bps}, split ${recomputed.offer.split_bps}`,
    );
  } catch (err) {
    check("underwriting recomputed from Horizon matches recorded offer and on-chain set_offer", false, String(err?.message || err));
  }

  // 2d. Live pool invariants + recorded final state
  try {
    const state = await simulateView(cid, "pool_state", [], adminPub);
    const totalAssets = BigInt(state.total_assets);
    const cash = await usdcBalance(cid, adminPub);
    const receivable = BigInt(state.total_receivable);
    const util = totalAssets > 0n ? Number((receivable * 10_000n) / totalAssets) : 0;
    check(
      "live total_assets == pool USDC cash + total_receivable",
      totalAssets === cash + receivable,
      `${totalAssets} == ${cash} + ${receivable}`,
    );
    check(
      "live utilization matches receivable/assets and is within cap",
      Number(state.utilization_bps) === util && Number(state.utilization_bps) <= Number(state.max_utilization_bps),
      `${state.utilization_bps} bps (expected ${util}, max ${state.max_utilization_bps})`,
    );
    const recPool = p2.final_state?.pool_state;
    check(
      "live pool state matches recorded P2 final_state",
      recPool &&
        BigInt(recPool.total_assets) === totalAssets &&
        BigInt(recPool.total_receivable) === receivable &&
        BigInt(recPool.available_liquidity) === BigInt(state.available_liquidity),
      `TVL ${Number(totalAssets) / 1e7} USDC, cash ${Number(cash) / 1e7}, receivable ${Number(receivable) / 1e7}`,
    );
    const shares = BigInt(await simulateView(cid, "shares_of", [addr(lpPub)], adminPub));
    check(
      "LP shares match recorded P2 final_state (100 shares)",
      shares === BigInt(p2.final_state.shares_of_lp) && shares === 100n * 10_000_000n,
      `${shares} units`,
    );
    const adv = await simulateView(cid, "advance_state", [addr(merchantPub)], adminPub);
    const recAdv = p2.final_state?.advance_state;
    check(
      "live active advance matches recorded P2 final_state",
      adv && recAdv && BigInt(adv.owed) === BigInt(recAdv.owed) && BigInt(adv.principal) === BigInt(recAdv.principal),
      adv ? `advance #${adv.id}, principal ${Number(adv.principal) / 1e7}, owed ${Number(adv.owed) / 1e7}` : "missing",
    );
  } catch (err) {
    check("live pool invariants", false, String(err?.message || err));
  }
  log("");

  // --- 3. Underwriting unit tests ---------------------------------------
  log("== 3. Underwriting unit tests (node --test scripts/underwriting.test.mjs) ==");
  const testRun = spawnSync(process.execPath, ["--test", path.join(ROOT, "scripts", "underwriting.test.mjs")], {
    cwd: ROOT,
    encoding: "utf8",
  });
  const testOut = `${testRun.stdout || ""}${testRun.stderr || ""}`;
  const passMatch = testOut.match(/# pass (\d+)/);
  const failMatch = testOut.match(/# fail (\d+)/);
  const uwPassed = passMatch ? Number(passMatch[1]) : 0;
  const uwFailed = failMatch ? Number(failMatch[1]) : 1;
  const testOk = testRun.status === 0 && uwFailed === 0 && uwPassed > 0;
  if (testOk) {
    for (const line of testOut.split("\n").filter((l) => /^(ok|not ok|# (tests|pass|fail))/.test(l))) log(line);
  } else {
    log(testOut.slice(-1600));
  }
  check("underwriting unit tests", testOk, `${uwPassed} passed, ${uwFailed} failed`);
  log("");

  // --- 4. Rust test log --------------------------------------------------
  const testLog = fs.existsSync(path.join(ROOT, "deploy", "test.log"))
    ? fs.readFileSync(path.join(ROOT, "deploy", "test.log"), "utf8")
    : "";
  let rustPassed = 0;
  let rustFailed = 0;
  for (const m of testLog.matchAll(/test result: ok\. (\d+) passed; (\d+) failed/g)) {
    rustPassed += Number(m[1]);
    rustFailed += Number(m[2]);
  }
  if (rustPassed > 0) {
    log("== 4. Rust contract tests (recorded deploy/test.log) ==");
    check("rust contract tests (cargo test --workspace)", rustFailed === 0 && rustPassed >= 29, `${rustPassed} passed, ${rustFailed} failed`);
    log("");
  }

  // --- 5. App smoke ------------------------------------------------------
  const appRecord = fs.existsSync(path.join(ROOT, "deployments", "app.json"))
    ? readJson(path.join(ROOT, "deployments", "app.json"))
    : null;
  const appUrl = (process.env.APP_URL || appRecord?.url || "http://localhost:3000").replace(/\/$/, "");
  log(`== 5. App smoke (${appUrl}) ==`);
  const pages = [
    { path: "/", markers: ["Working capital for Stellar merchants", "Open judge console", "repaid at checkout"] },
    { path: "/merchant", markers: ["Merchant console", "Underwriting decision", "Sales history", merchantPub] },
    { path: "/lender", markers: ["Lender pool", "Pool accounting", "Deposit &amp; withdraw"] },
    { path: "/judge", markers: ["Verify Restock on Stellar testnet", cid, "P2 — live demo transactions"] },
    { path: "/proof", markers: ["Raw on-chain proof", "Verification output"] },
  ];
  let smokePassed = 0;
  for (const page of pages) {
    const url = `${appUrl}${page.path}`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      const html = await res.text();
      const missing = page.markers.filter((m) => !html.includes(m));
      const ok = res.status === 200 && missing.length === 0;
      if (ok) smokePassed += 1;
      check(`GET ${page.path} → 200 with expected content`, ok, `status ${res.status}${missing.length ? `, missing: ${missing.join(" / ")}` : ""}`);
    } catch (err) {
      check(`GET ${page.path} → 200 with expected content`, false, String(err?.message || err));
    }
  }
  log("");

  // --- summary -----------------------------------------------------------
  const p2AndOtherPassed = checks.filter((c) => c.ok).length;
  const totalPassed = p1Pass + p2AndOtherPassed;
  const total = p1Rows + checks.length;
  const totalFailed = total - totalPassed;
  log("== Summary ==");
  log(`${totalPassed}/${total} verification checks passed, ${totalFailed} failed.`);
  log(`P1 on-chain checks: ${p1Pass}/${p1Rows}`);
  log(`Rust tests: ${rustPassed} passed, ${rustFailed} failed (recorded)`);
  log(`Underwriting tests: ${uwPassed} passed, ${uwFailed} failed`);
  log(`App smoke: ${smokePassed}/${pages.length} pages`);
  log(`Explorer: ${dep.contract.explorer}`);

  fs.mkdirSync(path.join(ROOT, "deploy"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "deploy", "verify.txt"), lines.join("\n") + "\n");
  fs.writeFileSync(
    path.join(ROOT, "deploy", "app-smoke.txt"),
    lines.slice(lines.findIndex((l) => l.startsWith("== 5."))).join("\n") + "\n",
  );
  writeJson(path.join(ROOT, "deploy", "verify-summary.json"), {
    generated_at: new Date().toISOString(),
    app_url: appUrl,
    checks: { passed: totalPassed, total, failed: totalFailed },
    p1_checks: { passed: p1Pass, total: p1Rows },
    rust_tests: { passed: rustPassed, failed: rustFailed },
    underwriting_tests: { passed: uwPassed, failed: uwFailed, total: uwPassed + uwFailed },
    app_smoke: { passed: smokePassed, total: pages.length, url: appUrl },
    failures: [...(p1Ok ? [] : [{ label: "P1 verification", ok: false }]), ...checks.filter((c) => !c.ok)],
  });
  console.log(`\nwrote deploy/verify.txt, deploy/verify-summary.json, deploy/app-smoke.txt`);
  if (totalFailed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("VERIFY FAILED:", err?.stack || err);
  try {
    fs.mkdirSync(path.join(ROOT, "deploy"), { recursive: true });
    fs.writeFileSync(path.join(ROOT, "deploy", "verify.txt"), lines.join("\n") + `\nVERIFY FAILED: ${err?.message || err}\n`);
  } catch {}
  process.exit(1);
});
