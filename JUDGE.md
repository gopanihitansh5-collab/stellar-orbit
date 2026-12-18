# Restock — judge guide

**Working capital for Stellar merchants, repaid automatically at checkout.**

Restock gives Stellar merchants a USDC cash advance underwritten from their on-chain sales and repaid automatically at checkout — every sale pays the lender first, then the merchant.

Built for **Stellar Hacks: Full Orbit** (DoraHacks, Stellar Development Foundation).

## Live demo and links

| Where | URL |
|---|---|
| App | <https://restock-stellar-orbit.vercel.app> |
| Judge console (60-second path) | <https://restock-stellar-orbit.vercel.app/judge> |
| Merchant console | <https://restock-stellar-orbit.vercel.app/merchant> |
| Lender console | <https://restock-stellar-orbit.vercel.app/lender> |
| Raw verification output | <https://restock-stellar-orbit.vercel.app/proof> |
| Repository | <https://github.com/gopanihitansh5-collab/stellar-orbit> |
| Deployment record | [`DEPLOYMENTS.md`](./DEPLOYMENTS.md) · [`deployments/testnet.json`](./deployments/testnet.json) |

## Contract and asset (Stellar testnet)

| Item | Value |
|---|---|
| **RestockPool contract ID** | `CBIXECMVTZID6OOQUAJI5YLD632JHJTERHBOQ7UVDMVM7DFY6DED36XH` |
| Contract explorer | <https://stellar.expert/explorer/testnet/contract/CBIXECMVTZID6OOQUAJI5YLD632JHJTERHBOQ7UVDMVM7DFY6DED36XH> |
| **Wasm SHA-256** | `90b4ca3689ec295220d940ba912d0403ecf278e45564ae8ce847577f7d4bbc00` |
| Upload wasm tx | [`8a20dba1b6bb926bbda91c33afeeda089c7b6749f4258e06ba935edd4b4d7101`](https://stellar.expert/explorer/testnet/tx/8a20dba1b6bb926bbda91c33afeeda089c7b6749f4258e06ba935edd4b4d7101) (ledger 6309924) |
| Deploy + constructor tx | [`6cae34ee00473e81f5c5298fbed31f6b38a3d22f1dd3195bb408102a41e6826d`](https://stellar.expert/explorer/testnet/tx/6cae34ee00473e81f5c5298fbed31f6b38a3d22f1dd3195bb408102a41e6826d) (ledger 6309925) |
| **Asset** | Circle testnet USDC SAC `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` (`USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`, 7 decimals) |
| USDC SAC explorer | <https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA> |
| SDK / toolchain | `soroban-sdk = "=30.0.0"`, Rust 1.100.1, target `wasm32v1-none`, Node 22, Next.js 16.5.3 |

The contract uses the pre-existing Circle testnet USDC Stellar Asset Contract — no mock token, no custom asset.

## Everything is real — proof table

| Claim | Status | Proof |
|---|---|---|
| Soroban contract deployed on Stellar testnet | **Live** | Contract ID above; upload + deploy tx hashes above |
| Real Circle testnet USDC, not a mock | **Live** | SAC `CBIELTK6…DAMA`; trustline + DEX path-payment funding txs in [`DEPLOYMENTS.md`](./DEPLOYMENTS.md#funding-transactions-trustlines--usdc-acquisition) |
| Merchant sales history exists on-chain | **Live** | 27 real classic USDC payments (460 USDC, 9 unique payers) in ledgers 6310853–6310879; all 27 hashes in `deployments/testnet.json` → `p2.sales`; sample: [`23db5d56…`](https://stellar.expert/explorer/testnet/tx/23db5d56c58b90451eb92fcbf23b9a63aa365631a49db3f78e4b876f759781c7) |
| Underwriting runs on public Horizon data | **Live** | `npm run underwrite` → APPROVED, score 95/100, limit 69 USDC, factor 10,535 bps, split 1,025 bps; output in [`deploy/underwrite.txt`](./deploy/underwrite.txt). `npm run verify` recomputes this from Horizon and compares it to the on-chain offer |
| Refusal path is real and explained | **Live / tested** | Fresh merchant with no history → `REFUSED` with explicit reasons in [`deploy/underwrite-refused.txt`](./deploy/underwrite-refused.txt); over-utilization / empty-pool refusals covered by unit tests in [`scripts/underwriting.test.mjs`](./scripts/underwriting.test.mjs) |
| LP deposits USDC and receives shares | **Live** | P2 `deposit` tx [`e5df455f…`](https://stellar.expert/explorer/testnet/tx/e5df455fbbecdee0be21cec61bd380627cede892c029b8ae9d343a70e548fd34) (100 USDC → 100 shares); P1 `deposit` tx [`a718ca1e…`](https://stellar.expert/explorer/testnet/tx/a718ca1e5f689c51807bb225e5443e5348577be61719d2c128b0d96dd275c864) |
| Offer set from the underwriting output | **Live** | P2 `set_offer` tx [`91d82418…`](https://stellar.expert/explorer/testnet/tx/91d824182a70e98e47cf8f8c2feccabb208bf8b8f1a587e2366e72a697fa3997) — limit 69, factor 10,535, split 1,025, score 95; asserted equal to CLI output |
| Merchant draws an advance; `owed = principal × factor` | **Live** | P2 `accept_advance` tx [`38aae061…`](https://stellar.expert/explorer/testnet/tx/38aae061c889980ddc3a5e13c0f7568984cec10c147e63357a32ef9d54d6ab2c) — 50 USDC principal, owed 52.675; P1 advance tx [`67db6c6c…`](https://stellar.expert/explorer/testnet/tx/67db6c6c81297681df28989885817c5023c54df26b9401b09088a4b1934de6e6) — 50 USDC → owed 55 |
| Checkout sale splits atomically: lender first, merchant rest | **Live** | P2 `pay` tx 1 [`3f465d33…`](https://stellar.expert/explorer/testnet/tx/3f465d3349c1a987607e522927ed6236cbdbfbc79e5a5db3f64b35a58a150d54): 10 USDC → 1.025 pool / 8.975 merchant; `pay` tx 2 [`78aefcac…`](https://stellar.expert/explorer/testnet/tx/78aefcacb2e7692da6e536385cf5e17c643e7a1de311408eee8284a385f974bb): same split → owed 50.625 |
| Split is capped by `owed` and stops at zero | **Live (P1) / tested** | P1 sale split [`fd99e6e7…`](https://stellar.expert/explorer/testnet/tx/fd99e6e772dda78e8243446cc8756f1b9fe0231ab6bcf3b5fd3025d92d1d3ae2) (1 pool / 9 merchant, owed 54) then full `repay` [`774c4b1c…`](https://stellar.expert/explorer/testnet/tx/774c4b1c4d95aeccdbb534f1fbebc450f7d617601c61b4ce10806aad638d6838) → owed 0; pass-through and split-stop unit tests |
| LP withdraws principal + fee at NAV | **Live (P1)** | Withdraw 100 shares → 105 USDC: [`036e1f31…`](https://stellar.expert/explorer/testnet/tx/036e1f310a54e56b889a7a4b3ce9eea357c3bb95f0c7237315db985642de0710) — pool returns to empty |
| Unit + property tests pass | **Pass** | `cargo test --workspace` → **32 passed** (29 unit tests + 3 proptest properties, 24 cases each = 72 generated scenarios); `node --test scripts/underwriting.test.mjs` → **11 passed**; log: [`deploy/test-p3.log`](./deploy/test-p3.log) |
| End-to-end verification against testnet + live app | **Pass** | `npm run verify` → **36/36 checks passed**; raw output: [`deploy/verify.txt`](./deploy/verify.txt), summary: [`deploy/verify-summary.json`](./deploy/verify-summary.json) |
| Live app renders live contract state | **Live** | Five routes return 200 with expected content: `/`, `/merchant`, `/lender`, `/judge`, `/proof` ([`deploy/app-smoke.txt`](./deploy/app-smoke.txt)) |
| CI runs the same checks on push/PR | **Configured** | [`.github/workflows/ci.yml`](./.github/workflows/ci.yml): Rust tests (`CARGO_BUILD_JOBS=1`), Node underwriting tests, Next.js production build. All three commands pass locally; workflow runs on GitHub Actions once the repo is public. No deploy/network secrets in CI |
| No keys or secrets committed | **Pass** | Tracked-file scan in [`deploy/secret-scan.txt`](./deploy/secret-scan.txt): only `.env.example` tracked; `.keys/` ignored; no seed/token/PEM patterns in tree or history |

## On-chain transaction hashes

### Phase 2 — seeded history, underwriting and live partially repaid advance

| Step | Contract fn | Tx hash | Ledger |
|---|---|---|---|
| 27 sales from 9 payers (460 USDC) | classic `payment` | all hashes in `deployments/testnet.json` → `p2.sales` (e.g. [`cc463ede…`](https://stellar.expert/explorer/testnet/tx/cc463eded1e6f09956736d43efb6781f300e2b69ab1f8fd6e0a08c4a21a34d37)) | 6310853–6310879 |
| LP deposits 100 USDC | `deposit` | [`e5df455fbbecdee0be21cec61bd380627cede892c029b8ae9d343a70e548fd34`](https://stellar.expert/explorer/testnet/tx/e5df455fbbecdee0be21cec61bd380627cede892c029b8ae9d343a70e548fd34) | 6310880 |
| Set offer (limit 69, factor 10,535 bps, split 1,025 bps, score 95) | `set_offer` | [`91d824182a70e98e47cf8f8c2feccabb208bf8b8f1a587e2366e72a697fa3997`](https://stellar.expert/explorer/testnet/tx/91d824182a70e98e47cf8f8c2feccabb208bf8b8f1a587e2366e72a697fa3997) | 6310883 |
| Merchant draws 50 USDC | `accept_advance` | [`38aae061c889980ddc3a5e13c0f7568984cec10c147e63357a32ef9d54d6ab2c`](https://stellar.expert/explorer/testnet/tx/38aae061c889980ddc3a5e13c0f7568984cec10c147e63357a32ef9d54d6ab2c) | 6310885 |
| Sale 1 — 10 USDC split 1.025 / 8.975 | `pay` | [`3f465d3349c1a987607e522927ed6236cbdbfbc79e5a5db3f64b35a58a150d54`](https://stellar.expert/explorer/testnet/tx/3f465d3349c1a987607e522927ed6236cbdbfbc79e5a5db3f64b35a58a150d54) | 6310887 |
| Sale 2 — 10 USDC split 1.025 / 8.975 | `pay` | [`78aefcacb2e7692da6e536385cf5e17c643e7a1de311408eee8284a385f974bb`](https://stellar.expert/explorer/testnet/tx/78aefcacb2e7692da6e536385cf5e17c643e7a1de311408eee8284a385f974bb) | 6310889 |

Live state: pool TVL **102.675 USDC** = 52.05 cash + 50.625 receivable; total shares 100; utilization **49.3%** vs 80% cap; advance #2 owed **50.625 USDC**.

### Phase 1 — full lifecycle to zero and LP withdrawal

| Step | Contract fn | Tx hash | Ledger |
|---|---|---|---|
| LP deposits 100 USDC | `deposit` | [`a718ca1e5f689c51807bb225e5443e5348577be61719d2c128b0d96dd275c864`](https://stellar.expert/explorer/testnet/tx/a718ca1e5f689c51807bb225e5443e5348577be61719d2c128b0d96dd275c864) | 6309935 |
| Set offer (limit 60, factor 1.10×, split 10%) | `set_offer` | [`cb30ec4270ad8b1ec94c92ff1415cff151d906ad6d1434c97e30ad4d4eb82449`](https://stellar.expert/explorer/testnet/tx/cb30ec4270ad8b1ec94c92ff1415cff151d906ad6d1434c97e30ad4d4eb82449) | 6309937 |
| Merchant draws 50 USDC (owed 55) | `accept_advance` | [`67db6c6c81297681df28989885817c5023c54df26b9401b09088a4b1934de6e6`](https://stellar.expert/explorer/testnet/tx/67db6c6c81297681df28989885817c5023c54df26b9401b09088a4b1934de6e6) | 6309939 |
| Sale 10 USDC split 1 / 9 | `pay` | [`fd99e6e772dda78e8243446cc8756f1b9fe0231ab6bcf3b5fd3025d92d1d3ae2`](https://stellar.expert/explorer/testnet/tx/fd99e6e772dda78e8243446cc8756f1b9fe0231ab6bcf3b5fd3025d92d1d3ae2) | 6309941 |
| Merchant repays remaining 54 | `repay` | [`774c4b1c4d95aeccdbb534f1fbebc450f7d617601c61b4ce10806aad638d6838`](https://stellar.expert/explorer/testnet/tx/774c4b1c4d95aeccdbb534f1fbebc450f7d617601c61b4ce10806aad638d6838) | 6309943 |
| LP withdraws 100 shares → 105 USDC | `withdraw` | [`036e1f310a54e56b889a7a4b3ce9eea357c3bb95f0c7237315db985642de0710`](https://stellar.expert/explorer/testnet/tx/036e1f310a54e56b889a7a4b3ce9eea357c3bb95f0c7237315db985642de0710) | 6309945 |

## Tests

```bash
# Rust: 29 unit tests + 3 property tests (24 cases each, 72 generated scenarios)
CARGO_BUILD_JOBS=1 cargo test --workspace

# Node: 11 underwriting unit tests (formula, cap, refusal paths, text render)
node --test scripts/underwriting.test.mjs

# End-to-end: P1 txs + P2 txs/sales + Horizon underwriting recompute + unit tests + 5 app pages
npm run verify
```

**Property tests** (`contracts/restock-pool/tests/invariants.rs`, `proptest 1.12`, 24 cases per property):

1. `random_action_sequences_preserve_invariants` — random sequences of `set_offer` / `deposit` / `withdraw` / `accept_advance` / `pay` / `repay`, checking after every step:
   - `total_assets == pool USDC cash + total_receivable`
   - `total_receivable == sum of owed` and `owed >= 0`
   - LP shares sum to `total_shares`, all non-negative
   - USDC conserved across LP1 + LP2 + merchant + customer + pool
   - `repaid <= sale`, `repaid + merchant_amount == sale`, split stops when owed is zero, repay never exceeds owed
   - deposit shares match NAV floor formula; withdraw amount equals pro-rata NAV and never exceeds pool cash
   - every success/failure matches the contract's preconditions
2. `advance_respects_utilization_cap_and_limits` — a draw succeeds iff within offer limit, pool cash and `max_utilization_bps`; any accepted advance leaves utilization ≤ cap; rejected draws leave state unchanged.
3. `withdraw_bounded_by_nav_and_liquidity` — withdrawals pay exactly `shares × total_assets / total_shares` (floored), bounded by available cash; over-NAV / over-cash / over-share requests fail with state unchanged.

Latest recorded run: **`cargo test --workspace`: 29 unit passed + 3 proptest passed, 0 failed** ([`deploy/test-p3.log`](./deploy/test-p3.log)); `node --test`: **11 passed**; `npm run verify`: **36/36**.

## Verification output (excerpt from `deploy/verify.txt`)

```text
[PASS] wasm sha256 == deployment wasm_hash
[PASS] all P2 flow transactions successful on Horizon  5/5
[PASS] all seeded sales transactions successful on Horizon  27/27
[PASS] underwriting recomputed from Horizon matches recorded offer and on-chain set_offer  score 94.99→95, limit 69, factor 10535, split 1025
[PASS] live total_assets == pool USDC cash + total_receivable  1026750000 == 520500000 + 506250000
[PASS] live utilization matches receivable/assets and is within cap  4930 bps (expected 4930, max 8000)
[PASS] underwriting unit tests  11 passed, 0 failed
[PASS] GET / → 200 with expected content  status 200
...
36/36 verification checks passed, 0 failed.
```

## 60-second judge path

1. Open <https://restock-stellar-orbit.vercel.app> — live pool/advance stats.
2. Open `/judge` — complete proof table with every contract ID and tx hash.
3. Open `/merchant` — underwriting score breakdown from 27 real Horizon payments, advance state, refusal path, 27 sales with explorer links.
4. Open `/lender` — pool TVL, cash vs receivable, utilization, share price/NAV.
5. Open `/proof` — raw `verify` + underwriting output.
6. Click any tx hash to verify it on Stellar Expert testnet.

## Honest limits

- **Testnet only.** Circle testnet USDC; no mainnet, no real funds. Demo signer keys live in the gitignored `.keys/` directory and are never committed; the web console is read-only and holds no keys.
- **Underwriting is a transparent heuristic**, not a credit bureau: only public Horizon USDC classic payments, no refunds/chargebacks/off-chain sales. Seeded testnet history is compressed into one day because Horizon cannot be backdated, so v1 does not score day-to-day consistency.
- **Revenue diversion is possible** if a merchant routes sales around the Restock checkout. Advances are capped at 30% of trailing sales and short-dated; production needs a collection account/revenue covenant. This is the #1 limitation.
- **No fiat, no KYC, no legal agreement.** Hackathon prototype, not a licensed lending product. No oracle or multi-asset normalization in v1.
- **Utilization cap nuance:** `max_utilization_bps` gates new advances. LP withdrawals are limited by cash and can raise the receivable/assets ratio above the cap; no new advance is allowed until utilization is back within the cap.
- **Demo advance is intentionally left open** (owed 50.625 USDC) so `/merchant` and `/lender` render live state. Repayment to zero and LP withdrawal at NAV were proven live in P1 and are covered by the Rust tests.
- **Console is read-only:** deposit/withdraw/advance/repay are executed via scripts (`scripts/demo-p1.mjs`, `scripts/seed-demo.mjs`); the app renders live state and split previews, not transactions. Interactive write buttons are not implemented.
- **CI** is configured in `.github/workflows/ci.yml`; all three jobs' commands pass locally. The workflow has not produced GitHub run history while the repo is private.

## Built by

One engineer (Hitanshu Gopani) with AI coding agents (Hermes / Claude Code / Codex). Every design decision, commit, test and deployment transaction is in the repo. AI assistance is disclosed; the code, tests and on-chain evidence are verifiable.

## Related work

Sash (unlisted, merchant credit with a demo token), LCRD Stellar (wallet credit scoring), OrbitAjo (ajo-payout credit). Restock differentiates on real Circle USDC, Horizon-driven underwriting with explicit refusal reasons, and pooled LP shares with a utilization cap. Details in [`SELECTION.md`](./SELECTION.md).

License: MIT
