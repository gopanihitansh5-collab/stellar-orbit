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
  shortAddr,
} from "../lib/format";
import TxLink from "../components/TxLink";
import AddrLink from "../components/AddrLink";
import MerchantSimulator from "../components/MerchantSimulator";

export const metadata = { title: "Merchant console" };
export const dynamic = "force-dynamic";

export default async function MerchantPage() {
  const state = await getChain();
  const dep = snapshot.deployment;
  const p2 = dep.p2 || {};
  const uw = p2.underwriting;
  const offer = uw?.offer;
  const adv = state.advance;
  const flow = p2.flow || [];
  const offerFlow = flow.find((f) => f.name === "set_offer");
  const acceptFlow = flow.find((f) => f.name === "accept_advance");
  const saleFlows = flow.filter((f) => f.name === "sale_split");
  const refusal = snapshot.artifacts.underwrite_refused;
  const payerLabels = new Map((p2.sales || []).map((s) => [s.tx, s.payer_label]));
  const sales = uw?.metrics?.sales30 || [];

  let owedInitial = 0;
  let repaid = 0;
  let progress = 0;
  let feeTotal = 0;
  if (adv) {
    const initialUnits = (BigInt(adv.principal) * BigInt(adv.factor_bps)) / 10000n;
    owedInitial = Number(initialUnits) / 1e7;
    repaid = Number(initialUnits - BigInt(adv.owed)) / 1e7;
    feeTotal = owedInitial - Number(adv.principal) / 1e7;
    progress = initialUnits > 0n ? (1 - Number(adv.owed) / Number(initialUnits)) * 100 : 0;
  }

  return (
    <>
      <section className="page-head">
        <div className="eyebrow">Merchant · borrowing side</div>
        <h1>Merchant console</h1>
        <p className="lead">
          Sales history read from Horizon, scored by the underwriting CLI, converted into an
          on-chain offer and accepted as a USDC advance. Every sale through Restock repays the
          pool first.
        </p>
        <div className="proof-strip">
          <span className="chip">
            Merchant <AddrLink address={config.merchant} full role="merchant" />
          </span>
          <span className="chip">
            <span className="dot" />{" "}
            {state.live ? "live on-chain state" : "recorded snapshot (RPC fallback)"}
          </span>
          <Link className="chip" href="/proof">
            Raw underwriting output →
          </Link>
        </div>
      </section>

      <section className="section" style={{ marginTop: 22 }}>
        <div className="grid g4">
          <div className="card stat">
            <div className="label">Owed remaining</div>
            <div className="value">
              {adv ? fmtUsdc(adv.owed) : "0.00"} <small>USDC</small>
            </div>
            <div className="sub">of {fmtNumber(owedInitial, 2)} USDC initial owed</div>
          </div>
          <div className="card stat">
            <div className="label">Advance principal</div>
            <div className="value">
              {adv ? fmtUsdc(adv.principal) : "0.00"} <small>USDC</small>
            </div>
            <div className="sub">
              factor fee {fmtNumber(feeTotal, 3)} USDC ({factorFromBps(adv?.factor_bps ?? 10000)})
            </div>
          </div>
          <div className="card stat">
            <div className="label">Repaid so far</div>
            <div className="value">
              {fmtNumber(progress, 1)}
              <small style={{ marginLeft: 0 }}>%</small>
            </div>
            <div className="bar" style={{ marginTop: 8 }}>
              <span style={{ width: `${Math.min(100, progress)}%` }} />
            </div>
            <div className="sub">{fmtNumber(repaid, 3)} USDC repaid at checkout</div>
          </div>
          <div className="card stat">
            <div className="label">Advance terms</div>
            <div className="value" style={{ fontSize: "1.35rem" }}>
              {adv ? factorFromBps(adv.factor_bps) : "—"}{" "}
              <small>· {adv ? pctFromBps(adv.split_bps, 2) : "—"} split</small>
            </div>
            <div className="sub">
              {adv ? `advance #${adv.id} · score ${offer?.score ?? "—"}` : "no active advance"}
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="grid g2">
          <div className="card" id="underwriting">
            <div className="card-head">
              <h3>Underwriting decision</h3>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <span className="pill ok">{uw?.decision || "—"}</span>
                <span className="pill info">Horizon + live pool</span>
              </div>
            </div>
            {uw ? (
              <>
                <div className="score-big">
                  <span className="num">{uw.score.value}</span>
                  <span className="muted">/ 100</span>
                  <span className="small faint" style={{ marginLeft: 6 }}>
                    formula {uw.score.raw.toFixed(2)} → rounded on-chain score {uw.offer.score}
                  </span>
                </div>
                <div className="breakdown">
                  {uw.score.breakdown.map((b) => (
                    <div className="breakdown-item" key={b.key}>
                      <span>{b.label}</span>
                      <span className="mono">
                        {b.points} / {b.max}
                      </span>
                      <div className="bar">
                        <span style={{ width: `${(b.points / b.max) * 100}%` }} />
                      </div>
                      <span className="detail" style={{ gridColumn: "1 / -1" }}>
                        {b.detail}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="grid g2" style={{ gap: 10, marginTop: 16 }}>
                  <dl className="kv">
                    <div>
                      <dt>30d volume (V30)</dt>
                      <dd>{fmtNumber(uw.metrics.volume30_usdc, 2)} USDC</dd>
                    </div>
                    <div>
                      <dt>30d payments (N30)</dt>
                      <dd>{uw.metrics.count30}</dd>
                    </div>
                    <div>
                      <dt>Unique payers (U30)</dt>
                      <dd>{uw.metrics.unique_payers30}</dd>
                    </div>
                  </dl>
                  <dl className="kv">
                    <div>
                      <dt>Largest payer share (C)</dt>
                      <dd>{fmtNumber(uw.metrics.largest_payer30.share_pct, 1)}%</dd>
                    </div>
                    <div>
                      <dt>90d volume (V90)</dt>
                      <dd>{fmtNumber(uw.metrics.volume90_usdc, 2)} USDC</dd>
                    </div>
                    <div>
                      <dt>Offer limit</dt>
                      <dd>{fmtNumber(offer.limit_usdc, 2)} USDC</dd>
                    </div>
                  </dl>
                </div>
                <p className="note" style={{ marginTop: 14 }}>
                  Score, limit, factor and split are recomputed from public Horizon data by{" "}
                  <code>scripts/underwrite.mjs</code> (v1 heuristic, documented in{" "}
                  <code>SELECTION.md</code>). Limit binding: {uw.limit_breakdown.binding}.
                </p>
              </>
            ) : (
              <p className="muted">No underwriting record in deployment snapshot.</p>
            )}
            {refusal ? (
              <div style={{ marginTop: 16 }}>
                <div className="card-head" style={{ marginBottom: 8 }}>
                  <h4>Refusal path — new merchant, no sales history</h4>
                  <span className="pill bad">REFUSED</span>
                </div>
                <p className="small muted" style={{ margin: "0 0 8px" }}>
                  Same engine, merchant <span className="mono">{shortAddr(refusal.merchant)}</span>:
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
              </div>
            ) : null}
          </div>

          <div className="card" id="offer">
            <div className="card-head">
              <h3>Offer → accept advance</h3>
              <span className="pill ok">executed on testnet</span>
            </div>
            {offer ? (
              <>
                <div className="grid g2" style={{ gap: 10 }}>
                  <div className="calc tight">
                    <div className="label small muted">Offer limit</div>
                    <div className="score-big" style={{ marginTop: 4 }}>
                      <span className="num" style={{ fontSize: "1.8rem" }}>
                        {fmtNumber(offer.limit_usdc, 2)}
                      </span>
                      <span className="muted">USDC</span>
                    </div>
                    <div className="small faint" style={{ marginTop: 4 }}>
                      0.30·V30 {fmtNumber(uw.limit_breakdown.thirty_pct_v30_usdc, 2)} · 0.15·V90{" "}
                      {fmtNumber(uw.limit_breakdown.fifteen_pct_v90_usdc, 2)} · 0.80·pool{" "}
                      {fmtNumber(uw.limit_breakdown.eighty_pct_pool_usdc, 2)}
                    </div>
                  </div>
                  <div className="calc tight">
                    <div className="label small muted">Factor / repayment split</div>
                    <div style={{ marginTop: 8, fontSize: "1.05rem", fontWeight: 600 }}>
                      {factorFromBps(offer.factor_bps)}{" "}
                      <span className="muted" style={{ fontWeight: 400, fontSize: "0.82rem" }}>
                        ({feePctFromBps(offer.factor_bps)} fee)
                      </span>
                    </div>
                    <div className="small muted" style={{ marginTop: 4 }}>
                      {pctFromBps(offer.split_bps, 2)} of every sale · score {offer.score} · expires
                      ledger {offer.expires_ledger}
                    </div>
                  </div>
                </div>

                <div className="timeline" style={{ marginTop: 18 }}>
                  <div className="tl-item">
                    <span className="tl-dot" />
                    <div className="tl-body">
                      <div className="tl-title">Underwriter sets offer from CLI output</div>
                      <div className="tl-sub">
                        <code>set_offer</code> · limit {fmtNumber(offer.limit_usdc, 2)} USDC, factor{" "}
                        {offer.factor_bps} bps, split {offer.split_bps} bps, score {offer.score} ·{" "}
                        <TxLink hash={offerFlow?.tx} ledger={offerFlow?.ledger} />
                      </div>
                    </div>
                  </div>
                  <div className="tl-item">
                    <span className="tl-dot" />
                    <div className="tl-body">
                      <div className="tl-title">
                        Merchant accepts {acceptFlow?.inputs?.amount_usdc || "50"} USDC advance
                      </div>
                      <div className="tl-sub">
                        <code>accept_advance</code> · advance #{acceptFlow?.result?.advance_id ?? adv?.id} · owed{" "}
                        {acceptFlow?.result?.advance?.owed ? fmtUsdc(acceptFlow.result.advance.owed) : "—"} USDC ·{" "}
                        <TxLink hash={acceptFlow?.tx} ledger={acceptFlow?.ledger} />
                      </div>
                    </div>
                  </div>
                  {saleFlows.map((s, i) => (
                    <div className="tl-item" key={s.tx}>
                      <span className="tl-dot" />
                      <div className="tl-body">
                        <div className="tl-title">Checkout sale {i + 1} — atomic split at the till</div>
                        <div className="tl-sub">
                          <code>pay</code> · 10 USDC →{" "}
                          <span className="mint">{fmtUsdc(s.result.repaid, 3)} pool</span> /{" "}
                          <span style={{ color: "var(--blue)" }}>
                            {fmtUsdc(s.result.merchant_amount, 3)} merchant
                          </span>{" "}
                          · owed after {fmtUsdc(s.result.owed_after, 3)} ·{" "}
                          <TxLink hash={s.tx} ledger={s.ledger} />
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="tl-item">
                    <span className="tl-dot" style={{ background: "var(--line-strong)", boxShadow: "none" }} />
                    <div className="tl-body">
                      <div className="tl-title muted">Next on-chain action (P3 dashboard)</div>
                      <div className="tl-sub">
                        Merchant calls <code>repay(merchant, amount)</code> to settle the remaining{" "}
                        {adv ? fmtUsdc(adv.owed) : "—"} USDC; a second advance is rejected with{" "}
                        <code>AdvanceActive</code> until <code>owed = 0</code>. This read-only console
                        never holds keys.
                      </div>
                    </div>
                  </div>
                </div>
                <div className="calc" style={{ marginTop: 16 }}>
                  <div className="calc-head" style={{ marginBottom: 10 }}>
                    <h4>Live pool position</h4>
                    <span className="pill info">{state.live ? "live" : "snapshot"}</span>
                  </div>
                  <dl className="kv">
                    <div>
                      <dt>Pool TVL</dt>
                      <dd>{fmtUsdc(state.pool.total_assets)} USDC</dd>
                    </div>
                    <div>
                      <dt>Available liquidity</dt>
                      <dd>{fmtUsdc(state.pool.available_liquidity)} USDC</dd>
                    </div>
                    <div>
                      <dt>Outstanding receivable</dt>
                      <dd>{fmtUsdc(state.pool.total_receivable)} USDC</dd>
                    </div>
                    <div>
                      <dt>Utilization</dt>
                      <dd>
                        {pctFromBps(state.pool.utilization_bps)} of{" "}
                        {pctFromBps(state.pool.max_utilization_bps)} cap
                      </dd>
                    </div>
                  </dl>
                </div>
              </>
            ) : (
              <p className="muted">No offer data in snapshot.</p>
            )}
          </div>
        </div>
      </section>

      {offer ? (
        <section className="section">
          <div className="card">
            <div className="card-head">
              <h3>Offer &amp; checkout simulator</h3>
              <span className="pill">interactive preview</span>
            </div>
            <MerchantSimulator
              offerLimitUsdc={offer.limit_usdc}
              factorBps={offer.factor_bps}
              splitBps={offer.split_bps}
              owedUsdc={adv ? Number(adv.owed) / 1e7 : 0}
              score={offer.score}
            />
          </div>
        </section>
      ) : null}

      <section className="section" id="sales">
        <div className="section-head">
          <div>
            <h2>Sales history</h2>
            <p>
              {sales.length} seeded classic USDC payments to the merchant, read by underwriting from
              Horizon. Every row links to its testnet transaction.
            </p>
          </div>
          <span className="pill info">
            {uw ? `${fmtNumber(uw.metrics.volume30_usdc, 2)} USDC · ${uw.metrics.count30} payments · ${uw.metrics.unique_payers30} payers` : ""}
          </span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Time (UTC)</th>
                <th>Payer</th>
                <th className="num">Amount (USDC)</th>
                <th>Transaction</th>
              </tr>
            </thead>
            <tbody>
              {sales.map((s, i) => (
                <tr key={s.tx}>
                  <td className="faint">{sales.length - i}</td>
                  <td className="small muted">{fmtDate(s.created_at)}</td>
                  <td>
                    <span className="small">{payerLabels.get(s.tx) || "customer"}</span>{" "}
                    <span className="mono faint" style={{ fontSize: "0.7rem" }}>
                      {shortAddr(s.payer)}
                    </span>
                  </td>
                  <td className="num">{fmtNumber(s.amount_usdc, 2)}</td>
                  <td>
                    <TxLink hash={s.tx} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note" style={{ marginTop: 10 }}>
          These are real testnet USDC transfers (Horizon <code>payment</code> operations). The two
          10 USDC checkout sales after the advance go through the contract&apos;s{" "}
          <code>pay()</code> split and appear in the offer timeline above, not as classic payments.
        </p>
      </section>
    </>
  );
}
