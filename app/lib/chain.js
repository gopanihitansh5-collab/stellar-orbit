// Server-side Stellar testnet reads for the Restock demo console.
// Reads live RestockPool state via Soroban RPC simulation; if RPC is slow or
// unavailable, falls back to the recorded final_state from deployments/testnet.json.
import { cache } from "react";
import {
  Address,
  BASE_FEE,
  Horizon,
  Networks,
  Operation,
  TransactionBuilder,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";
import snapshot from "./snapshot.json";

const dep = snapshot.deployment;
export const config = {
  contractId: dep.contract.contract_id,
  wasmHash: dep.contract.wasm_hash,
  explorer: dep.contract.explorer,
  usdcSac: dep.token.sac,
  admin: dep.accounts.admin.public_key,
  lp: dep.accounts.lp.public_key,
  merchant: dep.accounts.merchant.public_key,
  customer: dep.accounts.customer.public_key,
  rpcUrl: process.env.SOROBAN_RPC_URL || dep.rpc_url,
  horizonUrl: process.env.HORIZON_URL || dep.horizon_url,
};

const server = new rpc.Server(config.rpcUrl);
const horizon = new Horizon.Server(config.horizonUrl);
const TIMEOUT_MS = 5500;
const TTL_MS = 15_000;

function withTimeout(promise) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("RPC timeout")), TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function simulate(account, contract, fn, args = []) {
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.invokeContractFunction({ contract, function: fn, args }))
    .setTimeout(30)
    .build();
  const sim = await withTimeout(server.simulateTransaction(tx));
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error || `simulate ${fn} failed`);
  if (!sim.result?.retval) return null;
  const value = scValToNative(sim.result.retval);
  return value === undefined ? null : value;
}

const addrVal = (pub) => new Address(pub).toScVal();

function fallbackState(reason) {
  const fs = dep.p2?.final_state || {};
  const pool = fs.pool_state || {
    total_assets: "0",
    total_shares: "0",
    available_liquidity: "0",
    total_receivable: "0",
    utilization_bps: 0,
    max_utilization_bps: 8000,
  };
  const adv = fs.advance_state;
  const bal = fs.balances || {};
  return {
    live: false,
    source: "recorded snapshot",
    note: reason,
    fetched_at: new Date().toISOString(),
    pool: {
      total_assets: String(pool.total_assets ?? "0"),
      total_shares: String(pool.total_shares ?? "0"),
      available_liquidity: String(pool.available_liquidity ?? "0"),
      total_receivable: String(pool.total_receivable ?? "0"),
      utilization_bps: Number(pool.utilization_bps ?? 0),
      max_utilization_bps: Number(pool.max_utilization_bps ?? 8000),
    },
    advance: adv
      ? {
          id: String(adv.id),
          merchant: String(adv.merchant),
          principal: String(adv.principal),
          owed: String(adv.owed),
          factor_bps: Number(adv.factor_bps),
          split_bps: Number(adv.split_bps),
          started_ledger: Number(adv.started_ledger),
        }
      : null,
    offer: null,
    shares_lp: String(fs.shares_of_lp ?? "0"),
    balances: {
      pool: String(bal.pool_usdc ?? "0"),
      lp: String(bal.lp_usdc ?? "0"),
      merchant: String(bal.merchant_usdc ?? "0"),
      customer: String(bal.customer_usdc ?? "0"),
    },
  };
}

let memo = { at: 0, value: null };

async function loadChainState() {
  const now = Date.now();
  if (memo.value && now - memo.at < TTL_MS) return memo.value;

  try {
    const account = await withTimeout(horizon.loadAccount(config.admin));
    const merchantArg = addrVal(config.merchant);
    const lpArg = addrVal(config.lp);
    const [poolRaw, advRaw, offerRaw, sharesRaw, poolBal, lpBal, merchantBal, customerBal] =
      await Promise.all([
        simulate(account, config.contractId, "pool_state", []),
        simulate(account, config.contractId, "advance_state", [merchantArg]),
        simulate(account, config.contractId, "offer", [merchantArg]),
        simulate(account, config.contractId, "shares_of", [lpArg]),
        simulate(account, config.usdcSac, "balance", [addrVal(config.contractId)]),
        simulate(account, config.usdcSac, "balance", [lpArg]),
        simulate(account, config.usdcSac, "balance", [merchantArg]),
        simulate(account, config.usdcSac, "balance", [addrVal(config.customer)]),
      ]);
    if (!poolRaw) throw new Error("empty pool_state simulation");

    const state = {
      live: true,
      source: "soroban-rpc",
      note: null,
      fetched_at: new Date().toISOString(),
      pool: {
        total_assets: String(poolRaw.total_assets),
        total_shares: String(poolRaw.total_shares),
        available_liquidity: String(poolRaw.available_liquidity),
        total_receivable: String(poolRaw.total_receivable),
        utilization_bps: Number(poolRaw.utilization_bps),
        max_utilization_bps: Number(poolRaw.max_utilization_bps),
      },
      advance: advRaw
        ? {
            id: String(advRaw.id),
            merchant: String(advRaw.merchant),
            principal: String(advRaw.principal),
            owed: String(advRaw.owed),
            factor_bps: Number(advRaw.factor_bps),
            split_bps: Number(advRaw.split_bps),
            started_ledger: Number(advRaw.started_ledger),
          }
        : null,
      offer: offerRaw
        ? {
            limit: String(offerRaw.limit),
            factor_bps: Number(offerRaw.factor_bps),
            split_bps: Number(offerRaw.split_bps),
            expires_ledger: Number(offerRaw.expires_ledger),
            score: Number(offerRaw.score),
          }
        : null,
      shares_lp: String(sharesRaw ?? "0"),
      balances: {
        pool: String(poolBal ?? "0"),
        lp: String(lpBal ?? "0"),
        merchant: String(merchantBal ?? "0"),
        customer: String(customerBal ?? "0"),
      },
    };
    memo = { at: now, value: state };
    return state;
  } catch (err) {
    const reason = String(err?.message || err).slice(0, 160);
    if (memo.value) {
      return { ...memo.value, live: false, note: `RPC unavailable, showing last live read: ${reason}` };
    }
    return fallbackState(`RPC unavailable, showing recorded state: ${reason}`);
  }
}

export const getChain = cache(loadChainState);
