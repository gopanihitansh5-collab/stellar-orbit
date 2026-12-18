# DoraHacks submission copy — Restock

Paste-ready fields for the **Stellar Hacks: Full Orbit** BUIDL form (parent handles submission; do not post automatically).

## Project name

Restock

## Tagline

Merchant USDC cash advances on Stellar, repaid automatically at checkout.

## Description

Restock gives Stellar merchants a USDC cash advance underwritten from their public on-chain sales history and repaid automatically at checkout — every sale pays the lender first, then the merchant.

**Problem.** Small merchants who accept USDC on Stellar still cannot borrow against their sales history: banks want collateral and paperwork, and local lenders are slow. Their revenue is already on a public ledger, but no one lets them borrow against it at the point of sale.

**How it works.**
1. **Underwrite** — `scripts/underwrite.mjs` reads the merchant's last 30/90 days of Horizon USDC payments (volume, payment count, unique payers, largest-payer concentration), computes a transparent 0–100 score, offer parameters and explicit refusal reasons.
2. **Offer & advance** — the underwriter sets an on-chain offer; the merchant accepts and receives USDC from the LP pool. The contract records `owed = principal × factor_bps / 10_000`.
3. **Repay at the till** — each checkout sale calls `pay(customer, merchant, amount)` once. The contract pulls USDC from the customer and splits it atomically: `repaid = min(owed, sale × split_bps / 10_000)` goes to the pool, the rest goes to the merchant. When `owed = 0`, the split stops permanently and sales pass 100% to the merchant.
4. **Lenders** — LPs deposit USDC for shares minted at NAV (`total_assets / total_shares`) and withdraw at NAV, limited by available liquidity. Advances are capped by `max_utilization_bps` (default 80%).
5. **Prove it** — every step is a testnet transaction; `/judge` and `/proof` render the proof table, and `npm run verify` re-checks hashes, Horizon underwriting and live pool invariants.

**Why Stellar.** Instant, cents-level settlement makes per-sale repayment viable (card rails cannot split a small sale in real time); USDC is the unit of account; Soroban enforces the split and lets merchants and lenders audit the same state.

**What is live on testnet.**
- `RestockPool` contract: `CBIXECMVTZID6OOQUAJI5YLD632JHJTERHBOQ7UVDMVM7DFY6DED36XH`
- Circle testnet USDC SAC: `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` (no mock asset)
- 27 real Horizon sales (460 USDC, 9 payers) → underwriting score 95 → on-chain offer (limit 69, factor 10,535 bps, split 1,025 bps) → 50 USDC advance (owed 52.675) → two 10 USDC checkout sales split 1.025 pool / 8.975 merchant → live owed 50.625 USDC, pool TVL 102.675 USDC
- P1 separately proved full repayment to zero and LP withdrawal at NAV (100 shares → 105 USDC)
- Refusal path shown for a fresh merchant with no history

**Tests and verification.**
- Rust: 29 unit tests + 3 proptests (24 cases each = 72 generated scenarios) — `cargo test --workspace` → 32 passed, 0 failed
- Node: 11 underwriting unit tests
- `npm run verify` → 36/36 checks passed against live testnet + live app

## Links

- Live demo: <https://restock-stellar-orbit.vercel.app>
- Judge console: <https://restock-stellar-orbit.vercel.app/judge>
- Repo: <https://github.com/gopanihitansh5-collab/stellar-orbit>
- Judge guide: <https://github.com/gopanihitansh5-collab/stellar-orbit/blob/main/JUDGE.md>
- Contract explorer: <https://stellar.expert/explorer/testnet/contract/CBIXECMVTZID6OOQUAJI5YLD632JHJTERHBOQ7UVDMVM7DFY6DED36XH>

## Tech stack

Rust / Soroban (`soroban-sdk 30.0.0`, target `wasm32v1-none`), Node 22 + `@stellar/stellar-sdk 17.4.0`, Next.js 16.5.3 App Router (read-only console), GitHub Actions CI, MIT license.

## Team / disclosure

One engineer (Hitanshu Gopani) with AI coding agents. Contracts, scripts, tests and deployments were built during the submission period; AI assistance is disclosed and all proofs are verifiable on testnet.

## Honest limitations

Testnet only; underwriting is a transparent heuristic on Horizon USDC payments; seeded history is compressed into one day; revenue diversion is possible without checkout integration; no fiat/KYC/legal agreement; the web console is read-only and write actions run through scripts; the demo advance is intentionally left open; the utilization cap gates new advances while LP withdrawals can raise the ratio above the cap.

## Submission checklist (do not skip)

- [ ] Make <https://github.com/gopanihitansh5-collab/stellar-orbit> public
- [ ] Submit BUIDL on DoraHacks with repo link, live URL, contract ID and tx hashes
- [ ] Confirm deadline: 2026-12-29 20:00 UTC / 2026-12-30 01:30 IST
