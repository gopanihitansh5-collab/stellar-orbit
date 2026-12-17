# Restock

**Working capital for Stellar merchants, repaid automatically at checkout.**

> Restock gives Stellar merchants a USDC cash advance underwritten from their on-chain sales and repaid automatically at checkout — every sale pays the lender first, then the merchant.

Built for **Stellar Hacks: Full Orbit** (DoraHacks, Stellar Development Foundation) · Deadline 2026-12-29 20:00 UTC.

## Status: selection locked, pre-build

This repository currently contains the project decision document only. No contracts have been written or deployed yet. Contract IDs and transaction hashes will be added in Phase 1 (P1) and recorded in `deployments/testnet.json` and the README proof table.

- **Decision doc:** [`SELECTION.md`](./SELECTION.md) — problem, users, competitor scan of the 320-build field, rubric scores, 3-phase build plan, risks/fallbacks, runbook.
- **P1 (next):** `RestockPool` Soroban contract on testnet + Circle testnet USDC loop + tx hashes.
- **P2:** underwriting CLI from Horizon, seeded demo, Next.js judge console + merchant/lender/storefront pages, Vercel deploy.
- **P3:** tests, CI, README proof table, `JUDGE.md`, demo script, public repo + DoraHacks submission.

## What it will do

1. **Underwrite** a merchant from their last 30/90 days of public USDC sales on Horizon — volume, payment count, unique payers, payer concentration — and print a score with reasons (or refuse).
2. **Advance** USDC from a lender pool to the merchant, recording `owed = principal × factor`.
3. **Repay at the till:** each checkout sale splits atomically — `min(owed, sale × split_bps)` to the pool, the rest to the merchant — until `owed = 0`, then the split stops.
4. **Prove it:** every step is a Stellar testnet transaction; `pnpm verify` re-checks the proof table, and `pnpm underwrite` recomputes the offer from chain data.

**Planned Stellar surfaces:** Soroban Rust contract (`soroban-sdk 30.0.0`, Stellar CLI 30.0.1), Circle testnet USDC SAC `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`, Horizon testnet for underwriting, Next.js + TypeScript `@stellar/stellar-sdk`.

## Planned layout

```
contracts/restock-pool/   # Soroban contract + tests
scripts/                  # deploy, seed-demo, underwrite, verify, demo
web/                      # Next.js judge console, merchant, storefront, lender, proof
deployments/              # testnet.json (contract ID, tx hashes) — filled in P1
proof/                    # verify + underwriting output
SELECTION.md              # decision doc (this repo's starting point)
```

## How to run

Not runnable yet — this is the pre-build skeleton. The target runbook is in [`SELECTION.md` §8](./SELECTION.md#8-how-to-run-intended-runbook-for-the-finished-repo); it lands with P1.

## Honest limits (planned)

Testnet only; demo keys server-side for one-click judging; underwriting is a transparent heuristic over public Horizon USDC history, not a credit bureau; revenue diversion off the checkout is possible and is documented as the top limitation; no fiat, KYC or legal agreement. Full list in SELECTION.md §9.

## Hackathon

- Hackathon: <https://dorahacks.io/hackathon/stellar-hacks-full-orbit>
- Judging: Working product 30 · Innovation 25 · Market fit 25 · Code quality 20

License: MIT (to be added with P1).
