"use client";

import { useState } from "react";
import { fmtNumber } from "../lib/format";

export default function LenderSimulator({
  totalAssetsUsdc,
  totalSharesUsdc,
  availableLiquidityUsdc,
  sharesLpUsdc,
}) {
  const [deposit, setDeposit] = useState(25);
  const [withdrawShares, setWithdrawShares] = useState(
    Math.max(1, Math.min(Math.floor(sharesLpUsdc), Math.floor(sharesLpUsdc / 2) || 1)),
  );

  const nav = totalSharesUsdc > 0 ? totalAssetsUsdc / totalSharesUsdc : 1;
  const mintedShares =
    totalSharesUsdc > 0 ? (deposit * totalSharesUsdc) / totalAssetsUsdc : deposit;
  const ownershipAfter =
    ((mintedShares / (totalSharesUsdc + mintedShares)) * 100) || 0;
  const withdrawValue = withdrawShares * nav;
  const liquid = Math.min(withdrawValue, availableLiquidityUsdc);
  const illiquid = withdrawValue > availableLiquidityUsdc;

  return (
    <div className="calc-grid">
      <div className="calc">
        <div className="calc-head">
          <h4>Deposit preview</h4>
          <span className="pill info">NAV {fmtNumber(nav, 4)} USDC / share</span>
        </div>
        <label className="range-label">
          <span>USDC to deposit</span>
          <strong>{fmtNumber(deposit, 0)} USDC</strong>
        </label>
        <input
          className="range"
          type="range"
          min="1"
          max="100"
          step="1"
          value={deposit}
          onChange={(e) => setDeposit(Number(e.target.value))}
          aria-label="Deposit amount in USDC"
        />
        <div className="range-scale">
          <span>1 USDC</span>
          <span>100 USDC</span>
        </div>
        <dl className="kv">
          <div>
            <dt>Shares minted</dt>
            <dd className="mint">{fmtNumber(mintedShares, 4)} shares</dd>
          </div>
          <div>
            <dt>Share price</dt>
            <dd>{fmtNumber(nav, 4)} USDC (unchanged by deposit)</dd>
          </div>
          <div>
            <dt>Pool ownership after</dt>
            <dd>{fmtNumber(ownershipAfter, 2)}%</dd>
          </div>
          <div>
            <dt>Formula</dt>
            <dd className="small">floor(amount × total_shares / total_assets)</dd>
          </div>
        </dl>
      </div>

      <div className="calc">
        <div className="calc-head">
          <h4>Withdraw preview</h4>
          <span className="pill">LP shares {fmtNumber(sharesLpUsdc, 0)}</span>
        </div>
        <label className="range-label">
          <span>Shares to redeem</span>
          <strong>{fmtNumber(withdrawShares, 0)} shares</strong>
        </label>
        <input
          className="range"
          type="range"
          min="1"
          max={Math.max(1, Math.floor(sharesLpUsdc))}
          step="1"
          value={withdrawShares}
          onChange={(e) => setWithdrawShares(Number(e.target.value))}
          aria-label="Shares to withdraw"
        />
        <div className="range-scale">
          <span>1 share</span>
          <span>all {fmtNumber(sharesLpUsdc, 0)} shares</span>
        </div>
        <dl className="kv">
          <div>
            <dt>NAV value of shares</dt>
            <dd>{fmtNumber(withdrawValue, 3)} USDC</dd>
          </div>
          <div>
            <dt>Available pool liquidity</dt>
            <dd>{fmtNumber(availableLiquidityUsdc, 3)} USDC</dd>
          </div>
          <div>
            <dt>Maximum withdrawable now</dt>
            <dd className={illiquid ? "amber" : "mint"}>{fmtNumber(liquid, 3)} USDC</dd>
          </div>
          <div>
            <dt>Limit check</dt>
            <dd className={illiquid ? "amber" : "small"}>
              {illiquid
                ? "Exceeds liquid cash — contract reverts InsufficientLiquidity"
                : "Within available liquidity"}
            </dd>
          </div>
        </dl>
      </div>
      <p className="calc-note">
        Preview only — this console is read-only. LPs sign deposit/withdraw calls with their own
        testnet key against the RestockPool contract.
      </p>
    </div>
  );
}
