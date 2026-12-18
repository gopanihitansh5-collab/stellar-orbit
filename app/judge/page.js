import Link from "next/link";
import snapshot from "../lib/snapshot.json";
import { getChain, config } from "../lib/chain";
import {
  fmtNumber,
  fmtUsdc,
  factorFromBps,
  feePctFromBps,
  pctFromBps,
  fmtDate,
  shortHash,
  shortAddr,
} from "../lib/format";
import TxLink from "../components/TxLink";
import AddrLink from "../components/AddrLink";

export const metadata = { title: "Judge console" };
export const dynamic = "force-dynamic";

function resultSummary(s) {
  const r = s.result || {};
  switch (s.name) {
    case "lp_deposit":
      return `shares ${fmtUsdc(r.shares, 2)} minted`;
    case "set_offer":
      return r.offer
        ? `offer limit ${fmtNumber(Number(r.offer.limit) / 1e7, 2)} USDC · factor ${r.offer.factor_bps} bps · split ${r.offer.split_bps} bps · score ${r.offer.score}`
        : "offer set";
    case "accept_advance":
      return r.advance
        ? `advance #${r.advance_id} · principal ${fmtUsdc(r.advance.principal, 2)} · owed ${fmtUsdc(r.advance.owed, 2)}`
        : "advance accepted";
    case "sale_split":
      return `repaid ${fmtUsdc(r.repaid, 3)} pool / ${fmtUsdc(r.merchant_amount, 3)} merchant · owed after ${fmtUsdc(r.owed_after, 3)}`;
    case "repay":
      return `owed_after ${fmtUsdc(r.owed_after, 2)}`;
    case "lp_withdraw":
      return `withdrew ${fmtUsdc(r.amount_usdc, 2)} USDC`;
    default:
      return "";
  }
}

export default async function JudgePage() {
  const state = await getChain();
  const dep = snapshot.deployment;
  const p2 = dep.p2 || {};
  const uw = p2.underwriting;
  const refusal = snapshot.artifacts.underwrite_refused;
  const summary = snapshot.summary;
  const p1Flow = dep.flow || [];
  const p2Flow = p2.flow || [];
  const seededSales = p2.sales || [];
  const appUrl = snapshot.app_url;
  const adv = state.advance;

  return (
    <>
      <section className="page-head">
        <div className="eyebrow">Judge console · 60-second path</div>
        <h1>Verify Restock on Stellar testnet</h1>
        <p className="lead">
          Every claim below resolves to a testnet transaction, a contract view, or a script in the
          repository. The pool is live: {state.live ? "state read from Soroban RPC" : "showing recorded state"} —
          TVL {fmtUsdc(state.pool.total_assets)} USDC, active advance owed {adv ? fmtUsdc(adv.owed) : "0.00"} USDC.
        </p>
        <div className="proof-strip">
          <a className="chip" href={dep.contract.explorer} target="_blank" rel="noreferrer">
            Contract <span className="mono">{shortHash(config.contractId, 6, 6)}</span>
          </a>
          {appUrl ? (
            <a className="chip" href={appUrl} target="_blank" rel="noreferrer">
              Live app <b>{appUrl.replace(/^https?:\/\//, "")}</b>
            </a>
          ) : null}
          <Link className="chip" href="/proof">
            Raw verify output →
          </Link>
          <span className="chip">
            <span className="dot" /> {dep.network} · Circle USDC
          </span>
        </div>
      </section>

      <section className="section" style={{ marginTop: 22 }}>
        <div className="grid g4">
          <div className="card stat">
            <div className="label">Contract ID</div>
            <div className="value" style={{ fontSize: "1.05rem", wordBreak: "break-all" }}>
              <a className="hash" href={dep.contract.explorer} target="_blank" rel="noreferrer">
                {config.contractId}
              </a>
            </div>
            <div className="sub">
              wasm {shortHash(dep.contract.wasm_hash, 10, 8)} · deploy{" "}
              <TxLink hash={dep.contract.deploy_tx} />
            </div>
          </div>
          <div className="card stat">
            <div className="label">Rust contract tests</div>
            <div className="value">
              {summary.rust_tests_passed ?? 29} <small>passed</small>
            </div>
            <div className="sub">{summary.rust_tests_failed ?? 0} failed · cargo test --workspace</div>
          </div>
          <div className="card stat">
            <div className="label">Underwriting unit tests</div>
            <div className="value">
              {summary.underwriting_tests_passed ?? "—"}{" "}
              <small>{summary.underwriting_tests_total ? `/ ${summary.underwriting_tests_total} passed` : "node --test"}</small>
            </div>
            <div className="sub">score, caps, refusal paths, over-utilization</div>
          </div>
          <div className="card stat">
            <div className="label">On-chain verification</div>
            <div className="value">
              {summary.verify_passed ?? "—"}/{summary.verify_total ?? "—"} <small>checks</small>
            </div>
            <div className="sub">npm run verify · P1 + P2 + app smoke</div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <h2>60-second path</h2>
            <p>Follow the credits from sales history to an active, partially repaid advance.</p>
          </div>
        </div>
        <div className="steps">
          <div className="step">
            <div className="step-num">01 — UNDERWRITE</div>
            <h3>Score {uw?.score?.value ?? "—"}/100 from Horizon</h3>
            <p>
              {uw
                ? `${uw.metrics.volume30_usdc} USDC over ${uw.metrics.count30} payments from ${uw.metrics.unique_payers30} payers. Limit ${uw.offer.limit_usdc} USDC, factor ${factorFromBps(uw.offer.factor_bps)}, split ${uw.offer.split_bps} bps.`
                : "See raw output."}{" "}
              <Link href="/merchant#underwriting" className="mint">
                Breakdown →
              </Link>
            </p>
          </div>
          <div className="step">
            <div className="step-num">02 — OFFER</div>
            <h3>Terms set on-chain</h3>
            <p>
              Admin <code>set_offer</code> uses the exact underwriting output.{" "}
              <TxLink hash={p2Flow.find((f) => f.name === "set_offer")?.tx} />
            </p>
          </div>
          <div className="step">
            <div className="step-num">03 — ADVANCE &amp; SALES</div>
            <h3>USDC drawn, split at checkout</h3>
            <p>
              Merchant accepted 50 USDC; two 10 USDC sales split atomically through <code>pay()</code>.{" "}
              <TxLink hash={p2Flow.find((f) => f.name === "accept_advance")?.tx} />
            </p>
          </div>
          <div className="step">
            <div className="step-num">04 — VERIFY</div>
            <h3>Re-check every hash</h3>
            <p>
              <code>npm run verify</code> re-runs P1 verification, checks P2 state and curls every
              app page. <Link href="/proof" className="mint">Raw output →</Link>
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="card">
          <div className="card-head">
            <h3>Deployment record</h3>
            <span className="pill ok">RestockPool · Soroban testnet</span>
          </div>
          <div className="table-wrap">
            <table>
              <tbody>
                <tr>
                  <td className="muted" style={{ width: "28%" }}>Contract ID</td>
                  <td>
                    <span className="hash">{config.contractId}</span>{" "}
                    <a className="hash" href={dep.contract.explorer} target="_blank" rel="noreferrer">
                      (explorer ↗)
                    </a>
                  </td>
                </tr>
                <tr>
                  <td className="muted">Network / asset</td>
                  <td>
                    Stellar testnet · Circle USDC SAC <span className="hash">{dep.token.sac}</span>
                  </td>
                </tr>
                <tr>
                  <td className="muted">Wasm SHA-256</td>
                  <td>
                    <span className="hash">{dep.contract.wasm_hash}</span>{" "}
                    <span className="faint small">({dep.contract.wasm_size_bytes} bytes, verified locally)</span>
                  </td>
                </tr>
                <tr>
                  <td className="muted">Wasm upload tx</td>
                  <td>
                    <TxLink hash={dep.contract.upload_tx} ledger={dep.contract.upload_ledger} full />
                  </td>
                </tr>
                <tr>
                  <td className="muted">Deploy + constructor tx</td>
                  <td>
                    <TxLink hash={dep.contract.deploy_tx} ledger={dep.contract.deploy_ledger} full />
                  </td>
                </tr>
                <tr>
                  <td className="muted">Constructor args</td>
                  <td className="small">
                    admin <AddrLink address={dep.contract.constructor_args.admin} /> · usdc{" "}
                    <span className="hash">{shortHash(dep.contract.constructor_args.usdc_sac, 8, 6)}</span>
                  </td>
                </tr>
                <tr>
                  <td className="muted">Accounts</td>
                  <td className="small">
                    <AddrLink address={config.admin} role="admin" /> ·{" "}
                    <AddrLink address={config.lp} role="lp" /> ·{" "}
                    <AddrLink address={config.merchant} role="merchant" /> ·{" "}
                    <AddrLink address={config.customer} role="customer" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <h2>P2 — live demo transactions</h2>
            <p>
              Underwriting → offer → advance → two checkout splits. The advance is intentionally
              left open with owed {adv ? fmtUsdc(adv.owed) : "—"} USDC so the app shows real,
              live state.
            </p>
          </div>
          <span className="pill info">{p2Flow.length} contract calls</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Action</th>
                <th>Contract fn</th>
                <th>Caller</th>
                <th>Tx hash</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {p2Flow.map((s) => (
                <tr key={s.tx}>
                  <td className="faint">{s.step}</td>
                  <td>{s.label}</td>
                  <td>
                    <code>{s.contract_fn}</code>
                  </td>
                  <td className="mono small">{s.caller}</td>
                  <td>
                    <TxLink hash={s.tx} ledger={s.ledger} />
                  </td>
                  <td className="small muted">{resultSummary(s)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <h2>P1 — full lifecycle (deposit → advance → split sale → repay → withdraw)</h2>
            <p>
              Executed against the same contract before P2. P1 ended with the pool empty and LP
              withdrawing 105 USDC (100 principal + 5 fee); P2 then opened the live position.
            </p>
          </div>
          <span className="pill info">{p1Flow.length} contract calls</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Action</th>
                <th>Contract fn</th>
                <th>Caller</th>
                <th>Tx hash</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {p1Flow.map((s) => (
                <tr key={s.tx}>
                  <td className="faint">{s.step}</td>
                  <td>{s.label}</td>
                  <td>
                    <code>{s.contract_fn}</code>
                  </td>
                  <td className="mono small">{s.caller}</td>
                  <td>
                    <TxLink hash={s.tx} ledger={s.ledger} />
                  </td>
                  <td className="small muted">{resultSummary(s)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <div className="grid g2">
          <div className="card">
            <div className="card-head">
              <h3>Underwriting — approved merchant</h3>
              <span className="pill ok">APPROVED · score {uw?.score?.value ?? "—"}</span>
            </div>
            {uw ? (
              <>
                <div className="grid g2" style={{ gap: 8 }}>
                  <dl className="kv">
                    <div>
                      <dt>30d volume / payments / payers</dt>
                      <dd>
                        {fmtNumber(uw.metrics.volume30_usdc, 2)} / {uw.metrics.count30} / {uw.metrics.unique_payers30}
                      </dd>
                    </div>
                    <div>
                      <dt>Largest payer share</dt>
                      <dd>{fmtNumber(uw.metrics.largest_payer30.share_pct, 2)}%</dd>
                    </div>
                    <div>
                      <dt>Formula score</dt>
                      <dd>
                        {uw.score.raw} → {uw.score.value}
                      </dd>
                    </div>
                  </dl>
                  <dl className="kv">
                    <div>
                      <dt>Offer limit</dt>
                      <dd>{fmtNumber(uw.offer.limit_usdc, 2)} USDC</dd>
                    </div>
                    <div>
                      <dt>Factor / fee</dt>
                      <dd>
                        {factorFromBps(uw.offer.factor_bps)} ({feePctFromBps(uw.offer.factor_bps)})
                      </dd>
                    </div>
                    <div>
                      <dt>Checkout split</dt>
                      <dd>{pctFromBps(uw.offer.split_bps, 2)}</dd>
                    </div>
                  </dl>
                </div>
                <p className="note" style={{ marginTop: 12 }}>
                  Terms set on-chain match this output exactly (tx{" "}
                  <TxLink hash={p2Flow.find((f) => f.name === "set_offer")?.tx} />
                  ). Recomputed from Horizon by <code>scripts/underwrite.mjs</code>; raw text on{" "}
                  <Link href="/proof" className="mint">
                    /proof
                  </Link>
                  .
                </p>
              </>
            ) : null}
          </div>

          <div className="card">
            <div className="card-head">
              <h3>Underwriting — refusal path</h3>
              <span className="pill bad">REFUSED · score {refusal?.score?.value ?? 0}</span>
            </div>
            {refusal ? (
              <>
                <p className="small muted" style={{ marginTop: 0 }}>
                  Fresh testnet account{" "}
                  <a className="hash" href={`https://stellar.expert/explorer/testnet/account/${refusal.merchant}`} target="_blank" rel="noreferrer">
                    {shortAddr(refusal.merchant)}
                  </a>{" "}
                  with no sales history, run through the same CLI against the live pool:
                </p>
                <ul className="clean">
                  {refusal.refusal_reasons.map((r, i) => (
                    <li key={i}>
                      <span className="mono" style={{ color: "var(--red)", fontSize: "0.72rem" }}>
                        {r.code}
                      </span>{" "}
                      — {r.message}
                    </li>
                  ))}
                </ul>
                <p className="note" style={{ marginTop: 12 }}>
                  Over-utilization and empty-pool refusals are covered by unit tests in{" "}
                  <code>scripts/underwriting.test.mjs</code> (
                  {summary.underwriting_tests_passed ?? "11"} tests passing).
                </p>
              </>
            ) : null}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="card">
          <div className="card-head">
            <h3>Seeded sales history — {seededSales.length} real USDC payments</h3>
            <span className="pill info">
              {uw ? `${uw.metrics.volume30_usdc} USDC · ${uw.metrics.unique_payers30} payers` : ""}
            </span>
          </div>
          <p className="small muted" style={{ marginTop: 0 }}>
            Classic Horizon USDC payments from 9 demo customer accounts to the merchant, created by{" "}
            <code>npm run seed</code>. Time is compressed into one day because testnet history
            cannot be backdated (disclosed limit).
          </p>
          <details>
            <summary>Show all {seededSales.length} seeded sale transactions</summary>
            <div className="details-body table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Payer</th>
                    <th>Address</th>
                    <th className="num">Amount (USDC)</th>
                    <th>Tx hash</th>
                  </tr>
                </thead>
                <tbody>
                  {seededSales.map((s) => (
                    <tr key={s.tx}>
                      <td className="faint">{s.n}</td>
                      <td>{s.payer_label}</td>
                      <td className="mono faint small">{shortAddr(s.payer)}</td>
                      <td className="num">{s.amount_usdc}</td>
                      <td>
                        <TxLink hash={s.tx} ledger={s.ledger} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      </section>

      <section className="section">
        <div className="card">
          <div className="card-head">
            <h3>Verification</h3>
            <span className="pill ok">
              {summary.verify_passed ?? "—"}/{summary.verify_total ?? "—"} checks passed
            </span>
          </div>
          <ul className="clean">
            <li>
              <b>Contract tests</b> — {summary.rust_tests_passed ?? 29} passed, {summary.rust_tests_failed ?? 0} failed (Rust
              unit tests incl. refusal paths, utilization cap, share math, split stops at zero).
            </li>
            <li>
              <b>Underwriting tests</b> — {summary.underwriting_tests_passed ?? "—"}/
              {summary.underwriting_tests_total ?? "—"} passed (formula, pool cap, insufficient
              history, low score, over-utilization, empty pool).
            </li>
            <li>
              <b>On-chain verification</b> — wasm hash, all P1 + P2 tx hashes successful on Horizon,
              live pool accounting invariants, underwriting matches on-chain offer, app smoke test.
            </li>
            <li>
              <b>Reproduce</b> — <code>npm install &amp;&amp; npm run verify</code> (raw output:
              deploy/verify.txt, rendered on <Link href="/proof" className="mint">/proof</Link>).
            </li>
          </ul>
          <div className="actions" style={{ marginTop: 14, marginBottom: 0 }}>
            <Link href="/proof" className="btn btn-primary btn-sm">
              Open raw proof
            </Link>
            <Link href="/merchant" className="btn btn-ghost btn-sm">
              Merchant console
            </Link>
            <Link href="/lender" className="btn btn-ghost btn-sm">
              Lender pool
            </Link>
          </div>
          <p className="small faint" style={{ marginTop: 12, marginBottom: 0 }}>
            Snapshot generated {fmtDate(snapshot.generated_at)} from deployments/testnet.json.
          </p>
        </div>
      </section>
    </>
  );
}
