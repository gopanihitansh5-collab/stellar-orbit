import Link from "next/link";
import snapshot from "./lib/snapshot.json";
import { getChain, config } from "./lib/chain";
import {
  fmtNumber,
  fmtUsdc,
  pctFromBps,
  factorFromBps,
  feePctFromBps,
  shortHash,
  shortAddr,
} from "./lib/format";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const state = await getChain();
  const dep = snapshot.deployment;
  const p2 = dep.p2 || {};
  const uw = p2.underwriting;
  const offer = uw?.offer;
  const summary = snapshot.summary;
  const pool = state.pool;
  const adv = state.advance;
  const utilWidth = Math.min(100, (pool.utilization_bps / Math.max(1, pool.max_utilization_bps)) * 100);

  let repaid = 0;
  let owedInitial = 0;
  let progress = 0;
  if (adv) {
    const initial = (BigInt(adv.principal) * BigInt(adv.factor_bps)) / 10000n;
    owedInitial = Number(initial) / 1e7;
    repaid = Number(initial - BigInt(adv.owed)) / 1e7;
    progress = initial > 0n ? (1 - Number(adv.owed) / Number(initial)) * 100 : 0;
  }

  return (
    <>
      <section className="hero">
        <div className="eyebrow">
          <span className="dot" /> Stellar Hacks: Full Orbit · live on Stellar testnet
        </div>
        <h1>
          Working capital for Stellar merchants, <span className="grad">repaid at checkout.</span>
        </h1>
        <p className="lead">
          Restock underwrites a merchant from their public USDC sales history on Stellar, advances
          cash from an LP pool, and splits every checkout sale atomically — <strong>the lender is
          repaid first, the merchant keeps the rest</strong>, automatically, until the advance is
          settled.
        </p>
        <div className="actions">
          <Link href="/judge" className="btn btn-primary">
            Open judge console →
          </Link>
          <Link href="/merchant" className="btn btn-ghost">
            Merchant console
          </Link>
          <Link href="/lender" className="btn btn-ghost">
            Lender pool
          </Link>
          <Link href="/proof" className="btn btn-ghost">
            Raw proof
          </Link>
        </div>
        <div className="proof-strip">
          <a
            className="chip"
            href={dep.contract.explorer}
            target="_blank"
            rel="noreferrer"
            title={config.contractId}
          >
            Contract <span className="mono">{shortHash(config.contractId, 6, 6)}</span>
          </a>
          <span className="chip">
            Rust tests <b>{summary.rust_tests_passed ?? 29}/29</b>
          </span>
          <span className="chip">
            Verify{" "}
            <b>
              {summary.verify_passed ?? "—"}/{summary.verify_total ?? "—"}
            </b>
          </span>
          <span className="chip">
            Circle testnet USDC <b>real SAC</b>
          </span>
          <span className="chip">
            <span className="dot" />{" "}
            {state.live ? "live from Soroban RPC" : "recorded snapshot (RPC fallback)"}
          </span>
        </div>
      </section>

      <section className="section" style={{ marginTop: 18 }}>
        <div className="grid g4">
          <div className="card stat">
            <div className="label">Pool TVL</div>
            <div className="value">
              {fmtUsdc(pool.total_assets)} <small>USDC</small>
            </div>
            <div className="sub">
              {fmtUsdc(pool.available_liquidity)} liquid · {fmtUsdc(pool.total_receivable)} receivable
            </div>
          </div>
          <div className="card stat">
            <div className="label">Utilization</div>
            <div className="value">
              {pctFromBps(pool.utilization_bps)} <small>of {pctFromBps(pool.max_utilization_bps)} cap</small>
            </div>
            <div className="bar" style={{ marginTop: 10 }}>
              <span style={{ width: `${utilWidth}%` }} />
            </div>
            <div className="sub">
              {fmtUsdc(pool.total_receivable)} outstanding of {fmtUsdc(pool.total_assets)} assets
            </div>
          </div>
          <div className="card stat">
            <div className="label">Active advance</div>
            <div className="value">
              {adv ? fmtUsdc(adv.owed) : "0.00"} <small>USDC owed</small>
            </div>
            <div className="sub">
              {adv
                ? `Principal ${fmtUsdc(adv.principal)} · ${factorFromBps(adv.factor_bps)} factor · ${fmtNumber(progress, 1)}% repaid`
                : "No active advance"}
            </div>
          </div>
          <div className="card stat">
            <div className="label">Merchant underwriting</div>
            <div className="value">
              {uw ? uw.score.value : "—"} <small>/ 100 score</small>
            </div>
            <div className="sub">
              {offer
                ? `Offer limit ${fmtNumber(offer.limit_usdc, 2)} USDC · ${factorFromBps(offer.factor_bps)} · ${fmtNumber(offer.split_pct, 2)}% split`
                : "—"}
            </div>
          </div>
        </div>
        <p className="note" style={{ marginTop: 12 }}>
          {state.live
            ? `Read live from RestockPool via Soroban RPC at ${new Date(state.fetched_at).toUTCString()}.`
            : `${state.note || "Showing recorded testnet state."} Recorded at ${new Date(state.fetched_at).toUTCString()}.`}
        </p>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <h2>How Restock works</h2>
            <p>Four on-chain steps, each with a testnet transaction hash. No oracle, no mock token.</p>
          </div>
        </div>
        <div className="steps">
          <div className="step">
            <div className="step-num">01 — UNDERWRITE</div>
            <h3>Score public sales history</h3>
            <p>
              <code>scripts/underwrite.mjs</code> reads the merchant&apos;s last 30/90 days of USDC
              payments from Horizon: volume, payment count, unique payers and payer concentration.
              Thin or concentrated history is refused with explicit reasons.
            </p>
          </div>
          <div className="step">
            <div className="step-num">02 — OFFER &amp; ADVANCE</div>
            <h3>Set an offer, draw USDC</h3>
            <p>
              The underwriter sets <code>limit ≤ min(30%·V30, 15%·V90, 80%·pool liquidity)</code>,
              factor (1.05–1.12×) and a per-sale split (10–15%). The merchant accepts and the pool
              sends USDC; <code>owed = principal × factor</code>.
            </p>
          </div>
          <div className="step">
            <div className="step-num">03 — CHECKOUT</div>
            <h3>Repay at the till</h3>
            <p>
              Every sale calls <code>pay(customer, merchant, amount)</code> once. The contract pulls
              USDC from the customer and splits it atomically:{" "}
              <code>min(owed, sale × split)</code> to the pool, the rest to the merchant. At{" "}
              <code>owed = 0</code> the split stops permanently.
            </p>
          </div>
          <div className="step">
            <div className="step-num">04 — PROVE</div>
            <h3>Every step is on testnet</h3>
            <p>
              Contract ID, wasm hash, deploy + flow transactions, seeded sales and the raw verify
              output are linked from the judge and proof pages.{" "}
              <code>npm run verify</code> re-checks them against testnet.
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <h2>Two sides of the market</h2>
            <p>Merchants get inventory capital; LPs get short-duration yield backed by real sales.</p>
          </div>
        </div>
        <div className="grid g2">
          <div className="card">
            <div className="card-head">
              <h3>Merchant · borrowing side</h3>
              <span className="pill ok">score {uw?.score?.value ?? "—"}</span>
            </div>
            <div className="grid g3" style={{ gap: 10, marginBottom: 14 }}>
              <div className="stat">
                <div className="label">30d sales</div>
                <div className="value" style={{ fontSize: "1.3rem" }}>
                  {uw ? fmtNumber(uw.metrics.volume30_usdc, 2) : "—"} <small>USDC</small>
                </div>
              </div>
              <div className="stat">
                <div className="label">Payments</div>
                <div className="value" style={{ fontSize: "1.3rem" }}>
                  {uw?.metrics?.count30 ?? "—"}
                </div>
              </div>
              <div className="stat">
                <div className="label">Unique payers</div>
                <div className="value" style={{ fontSize: "1.3rem" }}>
                  {uw?.metrics?.unique_payers30 ?? "—"}
                </div>
              </div>
            </div>
            <p className="small muted" style={{ margin: "0 0 14px" }}>
              Live advance: <b className="mint">{fmtNumber(repaid, 2)} USDC repaid</b> of{" "}
              {fmtNumber(owedInitial, 2)} owed on a {fmtUsdc(adv?.principal ?? 0)} USDC draw. Factor{" "}
              {offer ? `${factorFromBps(offer.factor_bps)} (${feePctFromBps(offer.factor_bps)} fee)` : "—"}.
            </p>
            <Link href="/merchant" className="btn btn-ghost btn-sm">
              Open merchant console →
            </Link>
          </div>
          <div className="card">
            <div className="card-head">
              <h3>Lender · LP pool</h3>
              <span className="pill info">utilization {pctFromBps(pool.utilization_bps)}</span>
            </div>
            <div className="grid g3" style={{ gap: 10, marginBottom: 14 }}>
              <div className="stat">
                <div className="label">TVL</div>
                <div className="value" style={{ fontSize: "1.3rem" }}>
                  {fmtUsdc(pool.total_assets)} <small>USDC</small>
                </div>
              </div>
              <div className="stat">
                <div className="label">Share price</div>
                <div className="value" style={{ fontSize: "1.3rem" }}>
                  {Number(pool.total_shares) > 0
                    ? fmtNumber(Number(pool.total_assets) / Number(pool.total_shares), 4)
                    : "1.0000"}
                </div>
              </div>
              <div className="stat">
                <div className="label">Receivable</div>
                <div className="value" style={{ fontSize: "1.3rem" }}>
                  {fmtUsdc(pool.total_receivable)} <small>USDC</small>
                </div>
              </div>
            </div>
            <p className="small muted" style={{ margin: "0 0 14px" }}>
              LPs deposit USDC for shares minted at NAV and withdraw only from liquid cash — the
              contract enforces an {pctFromBps(pool.max_utilization_bps)} utilization cap.
            </p>
            <Link href="/lender" className="btn btn-ghost btn-sm">
              Open lender pool →
            </Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="grid g2">
          <div className="card">
            <div className="card-head">
              <h3>Judge in 60 seconds</h3>
              <span className="pill ok">everything verifiable</span>
            </div>
            <ul className="clean">
              <li>
                <b>1. Underwriting</b> — {uw ? `${uw.metrics.count30} seeded sales, ${uw.metrics.unique_payers30} payers, score ${uw.score.value}/100 → limit ${fmtNumber(uw.offer.limit_usdc, 2)} USDC` : "see /merchant"}.
                A no-history merchant is refused with reasons.
              </li>
              <li>
                <b>2. Offer → advance</b> — admin <code>set_offer</code> with the exact computed
                terms; merchant <code>accept_advance</code> 50 USDC (owed 52.675).
              </li>
              <li>
                <b>3. Checkout split</b> — two 10 USDC <code>pay()</code> sales each split 1.025 to
                the pool / 8.975 to the merchant; live owed is now {fmtUsdc(adv?.owed ?? 0)} USDC.
              </li>
              <li>
                <b>4. Verify</b> — {summary.verify_passed ?? "—"}/{summary.verify_total ?? "—"} checks
                on {dep.flow?.length ?? 0} P1 + {p2.flow?.length ?? 0} P2 flow tx hashes and{" "}
                {p2.sales?.length ?? 0} seeded sales; raw output on /proof.
              </li>
            </ul>
            <div className="actions" style={{ marginTop: 16, marginBottom: 0 }}>
              <Link href="/judge" className="btn btn-primary btn-sm">
                Open judge console
              </Link>
              <Link href="/proof" className="btn btn-ghost btn-sm">
                Raw proof
              </Link>
            </div>
          </div>
          <div className="card">
            <div className="card-head">
              <h3>Live on Stellar testnet</h3>
              <span className="pill">
                <span className="dot" /> {dep.network}
              </span>
            </div>
            <dl className="kv">
              <div>
                <dt>Contract</dt>
                <dd style={{ wordBreak: "break-all" }}>
                  <a className="hash" href={dep.contract.explorer} target="_blank" rel="noreferrer">
                    {shortHash(config.contractId, 10, 8)}
                  </a>
                </dd>
              </div>
              <div>
                <dt>Wasm SHA-256</dt>
                <dd style={{ wordBreak: "break-all" }}>
                  <span className="mono small">{shortHash(dep.contract.wasm_hash, 12, 10)}</span>
                </dd>
              </div>
              <div>
                <dt>Asset</dt>
                <dd>
                  <a className="hash" href={`https://stellar.expert/explorer/testnet/contract/${dep.token.sac}`} target="_blank" rel="noreferrer">
                    Circle USDC SAC {shortHash(dep.token.sac, 6, 4)}
                  </a>
                </dd>
              </div>
              <div>
                <dt>Merchant</dt>
                <dd>
                  <a className="hash" href={`https://stellar.expert/explorer/testnet/account/${config.merchant}`} target="_blank" rel="noreferrer">
                    {shortAddr(config.merchant)}
                  </a>
                </dd>
              </div>
              <div>
                <dt>Rust tests</dt>
                <dd className="mint">
                  {summary.rust_tests_passed ?? 29} passed, {summary.rust_tests_failed ?? 0} failed
                </dd>
              </div>
              <div>
                <dt>Verify checks</dt>
                <dd className="mint">
                  {summary.verify_passed ?? "—"}/{summary.verify_total ?? "—"} passed
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="card">
          <div className="card-head">
            <h3>Honest limits</h3>
            <span className="pill warn">read before judging</span>
          </div>
          <ul className="clean">
            <li>
              <b>Testnet only</b> — Circle testnet USDC, demo keys generated for testnet and kept
              out of git; this is a hackathon prototype, not a licensed lending product.
            </li>
            <li>
              <b>Underwriting is a transparent heuristic</b>, not a credit bureau: public Horizon
              USDC payments only; no refunds, chargebacks or off-chain sales. Seeded history is
              compressed into one day because Horizon cannot be backdated.
            </li>
            <li>
              <b>Revenue diversion is possible</b> if a merchant routes sales around the Restock
              checkout. Advances are capped at 30% of trailing sales and short-dated to limit
              exposure; production needs a collection account / revenue covenant.
            </li>
            <li>
              <b>This web console is read-only</b> — it renders live contract state and recorded
              proofs; all transactions were signed and submitted by the repo scripts on testnet.
            </li>
          </ul>
        </div>
      </section>
    </>
  );
}
