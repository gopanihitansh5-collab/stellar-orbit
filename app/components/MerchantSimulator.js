"use client";

import { useState } from "react";
import { fmtNumber } from "../lib/format";

export default function MerchantSimulator({
  offerLimitUsdc,
  factorBps,
  splitBps,
  owedUsdc,
  score,
}) {
  const maxDraw = Math.max(1, Math.floor(offerLimitUsdc));
  const [draw, setDraw] = useState(Math.min(50, maxDraw));
  const [sale, setSale] = useState(10);

  const owedTotal = (draw * factorBps) / 10000;
  const fee = owedTotal - draw;
  const repaid = Math.min(owedUsdc, (sale * splitBps) / 10000);
  const merchantKeeps = sale - repaid;
  const owedAfter = Math.max(0, owedUsdc - repaid);
  const freshOwedAfter = Math.max(0, owedTotal - repaid);

  return (
    <div className="calc-grid">
      <div className="calc">
        <div className="calc-head">
          <h4>Advance preview</h4>
          <span className="pill info">score {score}</span>
        </div>
        <label className="range-label">
          <span>Draw amount</span>
          <strong>{fmtNumber(draw, 0)} USDC</strong>
        </label>
        <input
          className="range"
          type="range"
          min="1"
          max={maxDraw}
          step="1"
          value={draw}
          onChange={(e) => setDraw(Number(e.target.value))}
          aria-label="Draw amount in USDC"
        />
        <div className="range-scale">
          <span>1 USDC</span>
          <span>offer limit {fmtNumber(offerLimitUsdc, 2)} USDC</span>
        </div>
        <dl className="kv">
          <div>
            <dt>Principal to merchant</dt>
            <dd>{fmtNumber(draw, 2)} USDC</dd>
          </div>
          <div>
            <dt>Total owed (factor {fmtNumber(factorBps / 10000, 4)}×)</dt>
            <dd>{fmtNumber(owedTotal, 2)} USDC</dd>
          </div>
          <div>
            <dt>Factor fee</dt>
            <dd className="mint">{fmtNumber(fee, 2)} USDC ({(fee / draw * 100).toFixed(2)}%)</dd>
          </div>
          <div>
            <dt>Repayment per sale</dt>
            <dd>{fmtNumber(splitBps / 100, 2)}% of each checkout</dd>
          </div>
        </dl>
      </div>

      <div className="calc">
        <div className="calc-head">
          <h4>Checkout split preview</h4>
          <span className="pill">against live owed {fmtNumber(owedUsdc, 2)}</span>
        </div>
        <label className="range-label">
          <span>Customer sale</span>
          <strong>{fmtNumber(sale, 0)} USDC</strong>
        </label>
        <input
          className="range"
          type="range"
          min="1"
          max="50"
          step="1"
          value={sale}
          onChange={(e) => setSale(Number(e.target.value))}
          aria-label="Sale amount in USDC"
        />
        <div className="range-scale">
          <span>1 USDC</span>
          <span>50 USDC</span>
        </div>
        <div className="splitbar" aria-label="Sale split">
          <span
            className="split-pool"
            style={{ width: `${(repaid / sale) * 100}%` }}
            title="to pool"
          />
          <span
            className="split-merchant"
            style={{ width: `${(merchantKeeps / sale) * 100}%` }}
            title="to merchant"
          />
        </div>
        <dl className="kv">
          <div>
            <dt>
              <i className="swatch pool" /> To pool (repay owed)
            </dt>
            <dd className="mint">{fmtNumber(repaid, 3)} USDC</dd>
          </div>
          <div>
            <dt>
              <i className="swatch merchant" /> To merchant
            </dt>
            <dd>{fmtNumber(merchantKeeps, 3)} USDC</dd>
          </div>
          <div>
            <dt>Owed after this sale</dt>
            <dd>{fmtNumber(owedAfter, 3)} USDC</dd>
          </div>
          <div>
            <dt>If drawn at this size (fresh)</dt>
            <dd>{fmtNumber(freshOwedAfter, 3)} owed after</dd>
          </div>
        </dl>
      </div>
      <p className="calc-note">
        Preview only — the demo console is read-only and sends no transactions. On-chain
        actions were executed by scripts/seed-demo.mjs; hashes are linked on this page.
      </p>
    </div>
  );
}
