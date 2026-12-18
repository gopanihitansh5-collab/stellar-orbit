#!/usr/bin/env node
// Verify every P1 transaction hash in deployments/testnet.json against Stellar
// testnet (Horizon + Soroban RPC) and check the final on-chain pool state.
import crypto from "node:crypto";
import fs from "node:fs";
import {
  HORIZON_URL,
  addr,
  simulateView,
  DEPLOYMENT_PATH,
  WASM_PATH,
  loadOrCreateKeys,
} from "./lib.mjs";

async function getTx(hash) {
  const res = await fetch(`${HORIZON_URL}/transactions/${hash}`);
  if (res.ok) {
    const tx = await res.json();
    return {
      found: true,
      successful: tx.successful === true,
      ledger: tx.ledger,
      source: tx.source_account,
      ops: tx.operation_count,
      via: "horizon",
    };
  }
  return { found: false, successful: false, via: "horizon", status: res.status };
}

async function main() {
  const dep = JSON.parse(fs.readFileSync(DEPLOYMENT_PATH, "utf8"));
  const keys = loadOrCreateKeys();
  const cid = dep.contract.contract_id;
  const rows = [];
  let failures = 0;

  // 1. Local wasm matches recorded wasm hash.
  const wasm = fs.readFileSync(WASM_PATH);
  const localHash = crypto.createHash("sha256").update(wasm).digest("hex");
  const wasmOk = localHash === dep.contract.wasm_hash;
  rows.push({ item: "wasm sha256 == deployment wasm_hash", detail: localHash, ok: wasmOk });
  if (!wasmOk) failures += 1;

  // 2. Every recorded tx hash exists and succeeded.
  const txItems = [
    { step: "deploy.upload_wasm", hash: dep.contract.upload_tx },
    { step: "deploy.create_contract", hash: dep.contract.deploy_tx },
  ];
  if (dep.token?.sac_deploy_tx) txItems.push({ step: "usdc.deploy_sac", hash: dep.token.sac_deploy_tx });
  for (const f of dep.funding || []) {
    txItems.push({ step: `funding.${f.role}.${f.action}`, hash: f.tx });
  }
  for (const s of dep.flow || []) {
    txItems.push({ step: `flow.${s.step}.${s.name}`, hash: s.tx });
  }

  for (const item of txItems) {
    const info = await getTx(item.hash);
    const ok = info.found && info.successful;
    if (!ok) failures += 1;
    rows.push({
      item: item.step,
      hash: item.hash,
      ledger: info.ledger ?? "-",
      ok,
      detail: info.found ? `successful=${info.successful}` : `not found (${info.via})`,
    });
  }

  // 3. On-chain contract state checks.
  const adminPub = keys.admin.publicKey();
  let chainChecks = [];
  try {
    const adminView = await simulateView(cid, "admin", [], adminPub);
    const usdcView = await simulateView(cid, "usdc", [], adminPub);
    const state = await simulateView(cid, "pool_state", [], adminPub);
    const checks = [
      ["admin() == deployer/admin account", adminView === dep.accounts.admin.public_key, adminView],
      ["usdc() == USDC SAC", usdcView === dep.token.sac, usdcView],
      ["final total_assets == 0", BigInt(state.total_assets) === 0n, state.total_assets],
      ["final total_shares == 0", BigInt(state.total_shares) === 0n, state.total_shares],
      ["final total_receivable == 0", BigInt(state.total_receivable) === 0n, state.total_receivable],
    ];
    for (const [label, ok, detail] of checks) {
      chainChecks.push({ item: label, ok, detail: String(detail) });
      rows.push({ item: label, ok, detail: String(detail) });
      if (!ok) failures += 1;
    }
  } catch (err) {
    rows.push({ item: "on-chain state checks", ok: false, detail: String(err.message || err) });
    failures += 1;
  }

  console.log(`Restock P1 verification — contract ${cid}`);
  console.log(`network testnet · ${new Date().toISOString()}\n`);
  for (const r of rows) {
    const mark = r.ok ? "PASS" : "FAIL";
    console.log(`[${mark}] ${r.item}${r.hash ? `  ${r.hash}` : ""}${r.ledger ? `  ledger ${r.ledger}` : ""}${r.ok ? "" : `  -> ${r.detail}`}`);
  }
  console.log(`\n${rows.filter((r) => r.ok).length}/${rows.length} checks passed, ${failures} failed.`);
  console.log(`Explorer: ${dep.contract.explorer}`);
  if (failures > 0) process.exit(1);
}

main().catch((err) => {
  console.error("VERIFY FAILED:", err?.stack || err);
  process.exit(1);
});
