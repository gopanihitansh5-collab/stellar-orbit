#!/usr/bin/env node
// Build app/lib/snapshot.json from the repo's source-of-truth artifacts:
// deployments/testnet.json + deploy/*.txt|json. The Next.js pages render the
// proof tables from this snapshot (generated from deployments/testnet.json)
// and read live pool/advance numbers from Soroban RPC with a snapshot fallback.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readText = (rel) => {
  const p = path.join(ROOT, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
};
const readJson = (rel) => {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};
const tail = (text, lines = 60) => text.split("\n").slice(-lines).join("\n");

const deployment = JSON.parse(readText("deployments/testnet.json"));
const testLog = readText("deploy/test.log");
const verifyTxt = readText("deploy/verify.txt");
const seedLog = readText("deploy/seed-demo.log");
const appRecord = readJson("deployments/app.json");
const verifySummary = readJson("deploy/verify-summary.json");

let testsPassed = 0;
let testsFailed = 0;
for (const m of testLog.matchAll(/test result: ok\. (\d+) passed; (\d+) failed/g)) {
  testsPassed += Number(m[1]);
  testsFailed += Number(m[2]);
}
const verifyMatch = [...verifyTxt.matchAll(/(\d+)\/(\d+) checks passed/g)].pop();

const snapshot = {
  generated_at: new Date().toISOString(),
  app_url: appRecord?.url || process.env.APP_URL || null,
  deployment,
  artifacts: {
    verify_txt: verifyTxt,
    underwrite_txt: readText("deploy/underwrite.txt"),
    underwrite_refused_txt: readText("deploy/underwrite-refused.txt"),
    underwrite_refused: readJson("deploy/underwrite-refused.json"),
    test_log_tail: tail(testLog, 40),
    seed_demo_log_tail: tail(seedLog, 40),
  },
  summary: {
    rust_tests_passed: verifySummary?.rust_tests?.passed ?? testsPassed,
    rust_tests_failed: verifySummary?.rust_tests?.failed ?? testsFailed,
    underwriting_tests_passed: verifySummary?.underwriting_tests?.passed ?? null,
    underwriting_tests_total: verifySummary?.underwriting_tests?.total ?? null,
    verify_passed: verifySummary?.checks?.passed ?? (verifyMatch ? Number(verifyMatch[1]) : null),
    verify_total: verifySummary?.checks?.total ?? (verifyMatch ? Number(verifyMatch[2]) : null),
    app_smoke: verifySummary?.app_smoke ?? null,
  },
};

const outPath = path.join(ROOT, "app", "lib", "snapshot.json");
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(snapshot, null, 2) + "\n");
console.log(`wrote ${path.relative(ROOT, outPath)} (contract ${deployment.contract.contract_id})`);
