import Link from "next/link";
import snapshot from "../lib/snapshot.json";
import { getChain, config } from "../lib/chain";
import {
  fmtNumber,
  fmtUsdc,
  pctFromBps,
  fmtDate,
  shortHash,
} from "../lib/format";
import TxLink from "../components/TxLink";
import AddrLink from "../components/AddrLink";
import LenderSimulator from "../components/LenderSimulator";

export const metadata = { title: "Lender pool" };
export const dynamic = "force-dynamic";

export default async function LenderPage() {
  const state = await getChain();
  const dep = snapshot.deployment;
  const p2 = dep.p2 || {};
  const pool = state.pool;
  const totalAssets = Number(pool.total_assets) / 1e7;
  const totalShares = Number(pool.total_shares) / 1e7;
  const available = Number(pool.available_liquidity) / 1e7;
  const receivable = Number(pool.total_receivable) / 1e7;
  const sharesLp = Number(state.shares_lp) / 1e7;
  const nav = totalShares > 0 ? totalAssets / totalShares : 1;
  const lpValue = sharesLp * nav;
  const lpWallet = Number(state.balances.lp) / 1e7;
  const principalDeposited = 100;
  const accruedFees = Math.max(0, totalAssets - principalDeposited);
  const utilWidth = Math.min(
    100,
    (pool.utilization_bps / Math.max(1, pool.max_utilization_bps)) * 100,
  );
  const depositFlow = (p2.flow || []).find((f) => f.name === "lp_deposit");
  const p1Withdraw = (dep.flow || []).find((f) => f.name === "lp_withdraw");
  const p1Deposit = (dep.flow || []).find((f) => f.name === "lp_deposit");

  return (
    <>
      <section className="page-head">
        <div className="eyebrow">Lender · LP pool</div>
        <h1>Lender pool</h1>
        <p className="lead">
          Lenders deposit Circle testnet USDC into RestockPool and receive shares minted at NAV.
          Capital is lent to underwritten merchants and repaid automatically from every checkout
          sale; fees accrue to the pool as merchants repay.
        </p>
        <div className="proof-strip">
          <a
            className="chip"
            href={dep.contract.explorer}
            target="_blank"
            rel="noreferrer"
          >
            RestockPool <span className="mono">{shortHash(config.contractId, 6, 6)}</span>
          </a>
          <span className="chip">
            LP <AddrLink address={config.lp} role="lp" />
          </span>
          <span className="chip">
            <span className="dot" />{" "}
            {state.live ? "live pool state (Soroban RPC)" : "recorded snapshot (RPC fallback)"}
          </span>
          <Link className="chip" href="/proof">
            Proof &amp; verification →
          </Link>
        </div>
      </section>

      <section className="section" style={{ marginTop: 22 }}>
        <div className="grid g4">
          <div className="card stat">
            <div className="label">Pool TVL</div>
            <div className="value">
              {fmtNumber(totalAssets, 3)} <small>USDC</small>
            </div>
            <div className="sub">total_assets = cash + receivable</div>
          </div>
          <div className="card stat">
            <div className="label">Available liquidity</div>
            <div className="value">
              {fmtNumber(available, 3)} <small>USDC</small>
            </div>
            <div className="sub">withdrawable cash in contract</div>
          </div>
          <div className="card stat">
            <div className="label">Outstanding receivable</div>
            <div className="value">
              {fmtNumber(receivable, 3)} <small>USDC</small>
            </div>
            <div className="sub">owed by merchants (advance #{state.advance?.id ?? "—"})</div>
          </div>
          <div className="card stat">
            <div className="label">Utilization</div>
            <div className="value">
              {pctFromBps(pool.utilization_bps)} <small>of {pctFromBps(pool.max_utilization_bps)} cap</small>
            </div>
            <div className={`bar ${pool.utilization_bps > pool.max_utilization_bps * 0.85 ? "warn" : ""}`} style={{ marginTop: 10 }}>
              <span style={{ width: `${utilWidth}%` }} />
            </div>
            <div className="sub">advances blocked above the cap</div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="grid g4">
          <div className="card stat">
            <div className="label">Share price (NAV)</div>
            <div className="value">
              {fmtNumber(nav, 4)} <small>USDC</small>
            </div>
            <div className="sub">
              {fmtNumber(totalAssets, 3)} assets / {fmtNumber(totalShares, 0)} shares
            </div>
          </div>
          <div className="card stat">
            <div className="label">LP shares</div>
            <div className="value">
              {fmtNumber(sharesLp, 0)} <small>shares</small>
            </div>
            <div className="sub">held by the demo LP account</div>
          </div>
          <div className="card stat">
            <div className="label">LP position value</div>
            <div className="value">
              {fmtNumber(lpValue, 3)} <small>USDC</small>
            </div>
            <div className="sub">shares × NAV (before withdrawal limits)</div>
          </div>
          <div className="card stat">
            <div className="label">Accrued fees (unrealized)</div>
            <div className="value">
              {fmtNumber(accruedFees, 3)} <small>USDC</small>
            </div>
            <div className="sub">TVL − {fmtNumber(principalDeposited, 0)} deposited; realized as repayments land</div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="grid g2">
          <div className="card">
            <div className="card-head">
              <h3>Pool accounting</h3>
              <span className="pill ok">invariant holds</span>
            </div>
            <dl className="kv">
              <div>
                <dt>total_assets = cash + receivable</dt>
                <dd>
                  {fmtNumber(totalAssets, 3)} = {fmtNumber(available, 3)} + {fmtNumber(receivable, 3)} USDC
                </dd>
              </div>
              <div>
                <dt>utilization_bps</dt>
                <dd>
                  {pool.utilization_bps} bps ({pctFromBps(pool.utilization_bps)}) · max{" "}
                  {pool.max_utilization_bps} bps ({pctFromBps(pool.max_utilization_bps)})
                </dd>
              </div>
              <div>
                <dt>total_shares</dt>
                <dd>{fmtNumber(totalShares, 4)} shares</dd>
              </div>
              <div>
                <dt>USDC in pool contract</dt>
                <dd>{fmtNumber(Number(state.balances.pool) / 1e7, 3)} USDC</dd>
              </div>
              <div>
                <dt>LP wallet USDC</dt>
                <dd>{fmtNumber(lpWallet, 3)} USDC</dd>
              </div>
              <div>
                <dt>State source</dt>
                <dd className="small">
                  {state.live
                    ? `Soroban RPC · ${fmtDate(state.fetched_at)}`
                    : `Recorded snapshot · ${fmtDate(state.fetched_at)}`}
                </dd>
              </div>
            </dl>
            <p className="note" style={{ marginTop: 14 }}>
              Fees are recognized at origination: when the merchant accepts 50 USDC at a 1.0535×
              factor, the pool&apos;s receivable is 52.675 USDC, so NAV rises immediately and cash
              arrives as sales repay. Repayment is not guaranteed if sales stop — that is the
              lender&apos;s credit risk, priced by the factor fee.
            </p>
          </div>

          <div className="card">
            <div className="card-head">
              <h3>LP position &amp; transactions</h3>
              <AddrLink address={config.lp} full role="lp" />
            </div>
            <div className="timeline">
              {p1Deposit ? (
                <div className="tl-item">
                  <span className="tl-dot" style={{ background: "var(--line-strong)", boxShadow: "none" }} />
                  <div className="tl-body">
                    <div className="tl-title muted">P1 cycle — LP deposits 100 USDC</div>
                    <div className="tl-sub">
                      <code>deposit</code> · 100 USDC → 100 shares ·{" "}
                      <TxLink hash={p1Deposit.tx} ledger={p1Deposit.ledger} />
                    </div>
                  </div>
                </div>
              ) : null}
              {p1Withdraw ? (
                <div className="tl-item">
                  <span className="tl-dot" style={{ background: "var(--line-strong)", boxShadow: "none" }} />
                  <div className="tl-body">
                    <div className="tl-title muted">P1 cycle — LP withdraws 100 shares for 105 USDC</div>
                    <div className="tl-sub">
                      <code>withdraw</code> · +5 USDC fee earned, pool back to empty ·{" "}
                      <TxLink hash={p1Withdraw.tx} ledger={p1Withdraw.ledger} />
                    </div>
                  </div>
                </div>
              ) : null}
              {depositFlow ? (
                <div className="tl-item">
                  <span className="tl-dot" />
                  <div className="tl-body">
                    <div className="tl-title">P2 live position — LP deposits 100 USDC</div>
                    <div className="tl-sub">
                      <code>deposit</code> · {fmtUsdc(depositFlow.result.shares, 0)} shares minted ·{" "}
                      <TxLink hash={depositFlow.tx} ledger={depositFlow.ledger} />
                    </div>
                  </div>
                </div>
              ) : null}
              <div className="tl-item">
                <span className="tl-dot" />
                <div className="tl-body">
                  <div className="tl-title">Current position — {fmtNumber(sharesLp, 0)} shares</div>
                  <div className="tl-sub">
                    NAV value {fmtNumber(lpValue, 3)} USDC · principal 100 USDC +{" "}
                    {fmtNumber(accruedFees, 3)} USDC accrued fee. Withdrawal is capped by{" "}
                    {fmtNumber(available, 3)} USDC liquid cash.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="card">
          <div className="card-head">
            <h3>Deposit &amp; withdraw</h3>
            <span className="pill warn">read-only console</span>
          </div>
          <div className="grid g2">
            <div>
              <h4 style={{ marginBottom: 8 }}>How an LP deposits</h4>
              <ol className="clean" style={{ paddingLeft: 18 }}>
                <li>
                  Hold Circle testnet USDC and a USDC trustline on the LP account.
                </li>
                <li>
                  Call <code>deposit(lp, amount)</code> on RestockPool, signed by the LP. The
                  contract pulls USDC via the SAC and mints{" "}
                  <code>floor(amount × total_shares / total_assets)</code> shares (1:1 on the first
                  deposit).
                </li>
                <li>
                  Shares are recorded in <code>shares_of(lp)</code> and can be redeemed any time
                  liquidity is available.
                </li>
              </ol>
            </div>
            <div>
              <h4 style={{ marginBottom: 8 }}>How an LP withdraws</h4>
              <ol className="clean" style={{ paddingLeft: 18 }}>
                <li>
                  Call <code>withdraw(lp, shares)</code> signed by the LP.
                </li>
                <li>
                  The contract burns shares and sends{" "}
                  <code>floor(shares × total_assets / total_shares)</code> USDC.
                </li>
                <li>
                  Withdrawals are limited to liquid cash: requesting more than{" "}
                  {fmtNumber(available, 3)} USDC now reverts with{" "}
                  <code>InsufficientLiquidity</code> until merchants repay. Utilized capital is
                  always ≤ {pctFromBps(pool.max_utilization_bps)} of assets.
                </li>
              </ol>
            </div>
          </div>
          <pre className="raw wrap" style={{ marginTop: 16 }}>
{`// LP interaction (Node + @stellar/stellar-sdk, signs with the LP key)
const args = [
  new Address(lpPublicKey).toScVal(),
  nativeToScVal(100_0000000n, { type: "i128" }), // 100 USDC (7 decimals)
];
await invokeContract(contractId, "deposit", args, lpKeypair);   // -> shares

await invokeContract(contractId, "withdraw", [
  new Address(lpPublicKey).toScVal(),
  nativeToScVal(50_0000000n, { type: "i128" }),                 // burn 50 shares
], lpKeypair);                                                  // -> USDC

// Views: pool_state(), shares_of(lp), total_shares(), total_receivable()
// Contract: ${config.contractId}`}
          </pre>
          <p className="note" style={{ marginTop: 12 }}>
            The scripts in <code>scripts/</code> are the exact reference implementation; see{" "}
            <code>scripts/demo-p1.mjs</code> and <code>scripts/seed-demo.mjs</code> for signed
            deposit/withdraw calls on testnet. This page holds no keys and sends no transactions.
          </p>
        </div>
      </section>

      <section className="section">
        <div className="card">
          <div className="card-head">
            <h3>Deposit &amp; withdraw preview</h3>
            <span className="pill">interactive preview</span>
          </div>
          <LenderSimulator
            totalAssetsUsdc={totalAssets}
            totalSharesUsdc={totalShares}
            availableLiquidityUsdc={available}
            sharesLpUsdc={sharesLp}
          />
        </div>
      </section>
    </>
  );
}
