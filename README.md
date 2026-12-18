# Restock

**Working capital for Stellar merchants, repaid automatically at checkout.**

> Restock gives Stellar merchants a USDC cash advance underwritten from their on-chain sales and repaid automatically at checkout — every sale pays the lender first, then the merchant.

Built for **Stellar Hacks: Full Orbit** (DoraHacks, Stellar Development Foundation) · Deadline 2026-12-29 20:00 UTC.

## Status: Phase 1 complete — RestockPool live on Stellar testnet

The `RestockPool` Soroban contract is implemented, tested (29 unit tests) and deployed to Stellar testnet, and the full credit loop has been executed on-chain with **Circle testnet USDC**:

| Item | Value |
|---|---|
| **Contract ID** | `CBIXECMVTZID6OOQUAJI5YLD632JHJTERHBOQ7UVDMVM7DFY6DED36XH` |
| **Wasm SHA-256** | `90b4ca3689ec295220d940ba912d0403ecf278e45564ae8ce847577f7d4bbc00` |
| **Asset** | Circle testnet USDC SAC `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` (`USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`, 7 decimals) |
| **Demo loop** | LP deposit 100 USDC → offer (limit 60, factor 1.10×, split 10%) → advance 50 USDC (owed 55) → 10 USDC sale split (1 to pool, 9 to merchant) → repay 54 USDC → LP withdraws 105 USDC |
| **Proof / tx hashes** | [`DEPLOYMENTS.md`](./DEPLOYMENTS.md) · [`deployments/testnet.json`](./deployments/testnet.json) · [`deploy/verify.txt`](./deploy/verify.txt) |
| **Verification** | `node scripts/verify-p1.mjs` → 20/20 checks passed (all 15 txs successful, state consistent) |

**Roadmap:** **P2 (next):** underwriting CLI from Horizon, seeded demo, Next.js judge console + merchant/lender/storefront pages, Vercel deploy. **P3:** property/fuzz tests, CI, README proof table, `JUDGE.md`, public repo + DoraHacks submission.

## What it does

1. **Underwrite** (P2) a merchant from their last 30/90 days of public USDC sales on Horizon — volume, payment count, unique payers, payer concentration — and print a score with reasons (or refuse).
2. **Offer & advance:** the admin/underwriter sets an on-chain offer (`limit`, `factor_bps`, `split_bps`, `expires_ledger`, `score`). The merchant accepts and receives USDC from the LP pool; the contract records `owed = principal × factor_bps / 10_000`.
3. **Repay at the till:** each checkout sale calls `pay(customer, merchant, amount)` once. The contract pulls USDC from the customer and splits it atomically: `repaid = min(owed, amount × split_bps / 10_000)` to the pool, the rest to the merchant. When `owed = 0` the split stops and sales pass 100% to the merchant.
4. **Lenders:** LPs `deposit` USDC for shares minted at NAV (`total_assets / total_shares`) and `withdraw` shares for their NAV value, limited by available liquidity. Advances are capped at `max_utilization_bps` (default 8,000 = 80%).
5. **Prove it:** every step is a testnet transaction with a hash; `node scripts/verify-p1.mjs` re-checks them against testnet.

## Contract API (`contracts/restock-pool`)

- `__constructor(admin, usdc)`
- `deposit(lp, amount) -> shares`
- `withdraw(lp, shares) -> amount`
- `set_max_utilization(admin, bps)` (admin)
- `set_offer(admin, merchant, limit, factor_bps, split_bps, expires_ledger, score) -> Offer` (admin; one-time, consumed on accept)
- `accept_advance(merchant, amount) -> advance_id`
- `pay(customer, merchant, amount) -> PayResult { repaid, merchant_amount, owed_after }`
- `repay(merchant, amount) -> owed_after`
- Views: `pool_state()`, `offer(merchant)`, `advance_state(merchant)`, `has_active_advance(merchant)`, `shares_of(lp)`, `total_shares()`, `total_receivable()`, `admin()`, `usdc()`, `max_utilization_bps()`
- Events: `deposit`, `withdraw`, `offer_set`, `advance_accepted`, `sale_paid`, `repaid`, `max_utilization_set`
- Errors: `Unauthorized`, `InvalidAmount`, `InvalidFactor`, `SplitTooHigh`, `NoOffer`, `OfferExpired`, `OverLimit`, `AdvanceActive`, `NoActiveAdvance`, `InsufficientLiquidity`, `InvalidUtilization`, `InvalidExpiry`

**Accounting invariants:** `total_assets = usdc_balance_in_contract + total_receivable`; `total_receivable` is the sum of `owed`; shares mint/burn at NAV with floor rounding; at most one active advance per merchant; advances check both cash and `max_utilization_bps`; `repay ≤ owed` and `repay ≤ sale`; `owed = 0` permanently stops the split. Fees accrue to `total_assets` at origination (`owed − principal`), so LP share value reflects the receivable.

## Layout

```
contracts/restock-pool/   # Soroban contract (src/lib.rs) + unit tests (src/test.rs)
scripts/                  # Node 22 scripts: lib, deploy-testnet, demo-p1, verify-p1
deployments/testnet.json  # contract ID, wasm hash, accounts, funding + flow tx hashes
deploy/                   # build, test, deploy, demo and verify logs
DEPLOYMENTS.md            # P1 deployment record + tx table + tooling notes
SELECTION.md              # decision doc: market, competitor scan, 3-phase plan
```

## How to run

Prerequisites: Rust 1.84+ with `wasm32v1-none` target, Node 22+, and (optionally) Stellar CLI 30.x on a host with glibc ≥ 2.34.

```bash
# 1. build + test the contract
rustup target add wasm32v1-none
CARGO_BUILD_JOBS=1 cargo test --workspace
STELLAR_CLI_VERSION=30.1.0 CARGO_BUILD_JOBS=1 cargo build --target wasm32v1-none --release -p restock-pool
# with Stellar CLI 30.x installed, `stellar contract build` is equivalent

# 2. deploy to testnet (generates keys in .keys/testnet.json, gitignored; writes deployments/testnet.json)
npm install
REDEPLOY=1 node scripts/deploy-testnet.mjs

# 3. run the full demo loop and verify every hash against testnet
node scripts/demo-p1.mjs
node scripts/verify-p1.mjs
```

Why Node instead of `stellar contract deploy`? The prebuilt Stellar CLI v30.1.0 binary requires glibc ≥ 2.34 and this build host is Ubuntu 20.04 (glibc 2.31). The scripts call the same Soroban host functions through `@stellar/stellar-sdk 17.4.0` (upload wasm, create contract with constructor args, invoke). Details in [`DEPLOYMENTS.md`](./DEPLOYMENTS.md#tooling-note-honest).

## Honest limits (P1)

Testnet only; Circle testnet USDC; no fiat, KYC or legal agreement; this is a hackathon prototype, not a licensed lending product. Underwriting is a transparent heuristic over public Horizon USDC history (P2), not a credit bureau. Revenue diversion off the Restock checkout is possible and is the top production limitation — advances are capped relative to trailing sales and short-dated to limit exposure. The demo signer keys live only in the gitignored `.keys/testnet.json`; they are testnet-only and must never be used on mainnet. Full list in [`SELECTION.md` §9](./SELECTION.md#9-honest-limits-write-these-into-the-readme-before-judges-find-them).

## Hackathon

- Hackathon: <https://dorahacks.io/hackathon/stellar-hacks-full-orbit>
- Judging: Working product 30 · Innovation 25 · Market fit 25 · Code quality 20

License: MIT
