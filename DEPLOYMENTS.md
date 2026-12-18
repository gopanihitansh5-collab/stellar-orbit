# Restock — Deployments (Stellar testnet)

**Phase 3 status: complete** (2026-12-18 UTC). Testnet only — no mainnet, no real funds.
Phase 1 deployed the contract and ran the full loop to an empty pool; Phase 2 seeds real sales history, adds the underwriting CLI and runs a live, partially repaid advance on the same contract. Phase 3 adds property-based invariant tests (`contracts/restock-pool/tests/invariants.rs`), a GitHub Actions CI workflow, [`JUDGE.md`](./JUDGE.md) and [`llms.txt`](./llms.txt); on-chain state is unchanged from P2. Machine-readable source of truth: [`deployments/testnet.json`](./deployments/testnet.json). App: <https://restock-stellar-orbit.vercel.app> ([`deployments/app.json`](./deployments/app.json)).

## RestockPool contract

| Field | Value |
|---|---|
| Network | Stellar Testnet (Protocol 30) |
| SDK / toolchain | `soroban-sdk = "=30.0.0"`, `rustc 1.100.1`, target `wasm32v1-none` |
| Contract name | `RestockPool` |
| **Contract ID** | `CBIXECMVTZID6OOQUAJI5YLD632JHJTERHBOQ7UVDMVM7DFY6DED36XH` |
| Explorer | <https://stellar.expert/explorer/testnet/contract/CBIXECMVTZID6OOQUAJI5YLD632JHJTERHBOQ7UVDMVM7DFY6DED36XH> |
| **Wasm SHA-256** | `90b4ca3689ec295220d940ba912d0403ecf278e45564ae8ce847577f7d4bbc00` |
| Wasm size | 38,804 bytes |
| Upload wasm tx | [`8a20dba1b6bb926bbda91c33afeeda089c7b6749f4258e06ba935edd4b4d7101`](https://stellar.expert/explorer/testnet/tx/8a20dba1b6bb926bbda91c33afeeda089c7b6749f4258e06ba935edd4b4d7101) (ledger 6309924) |
| Deploy + constructor tx | [`6cae34ee00473e81f5c5298fbed31f6b38a3d22f1dd3195bb408102a41e6826d`](https://stellar.expert/explorer/testnet/tx/6cae34ee00473e81f5c5298fbed31f6b38a3d22f1dd3195bb408102a41e6826d) (ledger 6309925) |
| Constructor args | `admin = GBQ2WQVEN4FD32IDU4SPGJTUQO7VYDTAFWVHDYPXJOR3PJPBCXFL6PBS`, `usdc = CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |
| Deploy salt | `95aa4e53c8b156173ec7800c1a6ba6895ada12d66f5205e92d98f45a5a5aa320` |
| Deployed state | `pool_state = {total_assets: 0, total_shares: 0, available_liquidity: 0, total_receivable: 0, utilization_bps: 0, max_utilization_bps: 8000}` |

## Asset: Circle testnet USDC (real test USDC, not a mock)

| Field | Value |
|---|---|
| Asset | `USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` |
| SAC | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |
| Decimals | 7 (`decimals()` simulation returned `7`, `symbol()` returned `USDC`) |
| Deployed by us? | No — pre-existing Circle testnet USDC SAC (`create_stellar_asset_contract` simulated to `Error(Storage, ExistingValue)`) |
| How funded | Testnet DEX path payment `XLM -> USDC` (`pathPaymentStrictReceive`); Circle faucet was not used |

## Accounts (testnet only)

Secrets live in `.keys/testnet.json` (gitignored, never committed). All four accounts were created and funded with 10,000 XLM via Friendbot.

| Role | Public key | Purpose |
|---|---|---|
| admin | `GBQ2WQVEN4FD32IDU4SPGJTUQO7VYDTAFWVHDYPXJOR3PJPBCXFL6PBS` | contract deployer, admin / underwriter (`set_offer`, `set_max_utilization`) |
| lp | `GDRGBE2IS2W27WVJFR5QPTVRIHYJWRKFTHGTRO26ML4LWCBVS2QNR2BB` | liquidity provider (deposited 100 USDC) |
| merchant | `GAGZMASJRHO52J4QMOTMC57THQTVB6HMNFDFQE5FU7COFJMTZB7XEFSK` | borrowing merchant (drew 50 USDC) |
| customer | `GAN5Q4JLSLMK624JQOMWDHKFWB3L7XTFKWHXBU4NLCKUGT7NS6E2NI3J` | checkout customer (paid 10 USDC) |

## Funding transactions (trustlines + USDC acquisition)

| Role | Action | Tx hash | Ledger |
|---|---|---|---|
| admin | `changeTrust` USDC | [`c64d309f5eee2ad3c40ab1f1af1d3182bae4b5f5217fdb83337fecb74e43ee1f`](https://stellar.expert/explorer/testnet/tx/c64d309f5eee2ad3c40ab1f1af1d3182bae4b5f5217fdb83337fecb74e43ee1f) | 6309637 |
| lp | `changeTrust` USDC | [`11ae1bb549d5174641a39ef5eddab8f5a1d4568b21af6dcf509ec92b2c51d2c0`](https://stellar.expert/explorer/testnet/tx/11ae1bb549d5174641a39ef5eddab8f5a1d4568b21af6dcf509ec92b2c51d2c0) | 6309638 |
| merchant | `changeTrust` USDC | [`65a76689b9c1505df23ae146dfa2b7becfd6ec0f4ccdbe97405aa899eb6367b3`](https://stellar.expert/explorer/testnet/tx/65a76689b9c1505df23ae146dfa2b7becfd6ec0f4ccdbe97405aa899eb6367b3) | 6309639 |
| customer | `changeTrust` USDC | [`0add77015ee5831ef3b2c92650bb0bbff61b93b0af6fe393faf5ef7b6e721c55`](https://stellar.expert/explorer/testnet/tx/0add77015ee5831ef3b2c92650bb0bbff61b93b0af6fe393faf5ef7b6e721c55) | 6309640 |
| lp | path payment XLM→USDC (100 USDC, max 1,500 XLM) | [`d163b6f71fc70bfa4ef54814b92c734cc20943f33a01fcb3d76e95f33c3189d5`](https://stellar.expert/explorer/testnet/tx/d163b6f71fc70bfa4ef54814b92c734cc20943f33a01fcb3d76e95f33c3189d5) | 6309641 |
| customer | path payment XLM→USDC (15 USDC, max 225 XLM) | [`7b9c9841111d9663a1d18792ee80a273ba20c43f1051019d1196b5e16bd9e1e7`](https://stellar.expert/explorer/testnet/tx/7b9c9841111d9663a1d18792ee80a273ba20c43f1051019d1196b5e16bd9e1e7) | 6309642 |

## Demo flow — deposit → offer → advance → sale split → repay → withdraw

Every step below is a real testnet transaction, asserted by `scripts/demo-p1.mjs` and re-checked by `scripts/verify-p1.mjs`.

| # | Step | Contract fn | Caller | Tx hash | Ledger | Observed result |
|---|---|---|---|---|---|---|
| 1 | LP deposits 100 USDC | `deposit` | lp | [`a718ca1e5f689c51807bb225e5443e5348577be61719d2c128b0d96dd275c864`](https://stellar.expert/explorer/testnet/tx/a718ca1e5f689c51807bb225e5443e5348577be61719d2c128b0d96dd275c864) | 6309935 | 100 USDC shares minted; pool `total_assets = 100`, `available_liquidity = 100`, `total_receivable = 0` |
| 2 | Underwriter sets offer | `set_offer` | admin | [`cb30ec4270ad8b1ec94c92ff1415cff151d906ad6d1434c97e30ad4d4eb82449`](https://stellar.expert/explorer/testnet/tx/cb30ec4270ad8b1ec94c92ff1415cff151d906ad6d1434c97e30ad4d4eb82449) | 6309937 | limit 60 USDC, factor 11,000 bps (1.10×), split 1,000 bps (10%), expiry ledger 6314935, score 82 |
| 3 | Merchant accepts 50 USDC advance | `accept_advance` | merchant | [`67db6c6c81297681df28989885817c5023c54df26b9401b09088a4b1934de6e6`](https://stellar.expert/explorer/testnet/tx/67db6c6c81297681df28989885817c5023c54df26b9401b09088a4b1934de6e6) | 6309939 | advance id `1`, `principal = 50`, `owed = 55`; merchant receives 50 USDC; pool cash 50, receivable 55, `total_assets = 105`; offer consumed |
| 4 | Customer buys 10 USDC — atomic split | `pay` | customer | [`fd99e6e772dda78e8243446cc8756f1b9fe0231ab6bcf3b5fd3025d92d1d3ae2`](https://stellar.expert/explorer/testnet/tx/fd99e6e772dda78e8243446cc8756f1b9fe0231ab6bcf3b5fd3025d92d1d3ae2) | 6309941 | `repaid = 1` to pool, `merchant_amount = 9` to merchant, `owed_after = 54`; pool cash 51, receivable 54, `total_assets = 105`; merchant USDC 59, customer USDC 5 |
| 5 | Merchant repays remaining 54 USDC | `repay` | merchant | [`774c4b1c4d95aeccdbb534f1fbebc450f7d617601c61b4ce10806aad638d6838`](https://stellar.expert/explorer/testnet/tx/774c4b1c4d95aeccdbb534f1fbebc450f7d617601c61b4ce10806aad638d6838) | 6309943 | `owed_after = 0`; pool cash 105, receivable 0; merchant USDC 5 |
| 6 | LP withdraws 100 shares | `withdraw` | lp | [`036e1f310a54e56b889a7a4b3ce9eea357c3bb95f0c7237315db985642de0710`](https://stellar.expert/explorer/testnet/tx/036e1f310a54e56b889a7a4b3ce9eea357c3bb95f0c7237315db985642de0710) | 6309945 | LP receives **105 USDC** (100 principal + 5 fee); pool `total_assets = 0`, `total_shares = 0`, `total_receivable = 0` |

**Final balances:** LP `105.0000000 USDC` (+5), merchant `5.0000000 USDC` (+5 net: +50 advance +9 sale −54 repay), customer `5.0000000 USDC` (−10), pool `0`. Total USDC conserved at 115 (100 from LP + 15 from customer).

## Phase 2 — underwriting, seeded sales and live advance

P2 runs on the same `RestockPool` contract after the P1 loop left the pool empty. All hashes are in `deployments/testnet.json` under `p2`; script: [`scripts/seed-demo.mjs`](./scripts/seed-demo.mjs) (`npm run seed`).

### Seeded sales history

| Field | Value |
|---|---|
| Method | 9 fresh demo customer accounts (`.keys/demo-accounts.json`, gitignored; funded via Friendbot + DEX XLM→USDC) send **classic** USDC `payment` operations to the merchant |
| Payments | **27** transactions, ledgers 6310853–6310879 |
| Volume | **460.00 USDC** (V30 = V90 = 460) |
| Unique payers | **9**; largest payer 60 USDC = 13.04% of volume |
| Per-payer totals | 52, 60, 57, 54, 60, 60, 50, 40, 27 USDC |
| Full list | `p2.sales` in [`deployments/testnet.json`](./deployments/testnet.json) (tx hash + ledger per sale) |

A 10th fresh account, `new-merchant-no-history` (`GATWZFF4XP2RZN2CKKLT43EL24MHPMCPMMFHJTFWZZGOX3FEEWICPJ6L`), was funded with 0 sales to exercise the refusal path ([`deploy/underwrite-refused.txt`](./deploy/underwrite-refused.txt)).

### Underwriting output (`deploy/underwrite.txt`, `.json`)

- **Decision:** APPROVED · **score** 94.99 raw → **95** on-chain
  - volume 27.6/30 (460 vs 500 USDC) · payments 25/25 (27 vs 25) · payers 25/25 (9 vs 8) · concentration 17.4/20 (largest payer 13.04%)
- **Offer:** limit **69.00 USDC** (binding: 0.15 × V90 = 69; 0.30 × V30 = 138; 0.80 × pool 100 = 80), factor **10,535 bps** (1.0535×, 5.35% fee), split **1,025 bps** (10.25% of each sale), expiry ledger **6315880**
- **Refusal (fresh merchant):** `REFUSED` — `INSUFFICIENT_HISTORY` (volume 0 < 80, payments 0 < 3, payers 0 < 3) and `LOW_SCORE` (0 < 40). Over-utilization / empty-pool / unknown-pool refusals are covered by 11 unit tests in `scripts/underwriting.test.mjs`.

### P2 flow — live, partially repaid advance

| # | Step | Contract fn | Caller | Tx hash | Ledger | Observed result |
|---|---|---|---|---|---|---|
| 1 | LP deposits 100 USDC | `deposit` | lp | [`e5df455fbbecdee0be21cec61bd380627cede892c029b8ae9d343a70e548fd34`](https://stellar.expert/explorer/testnet/tx/e5df455fbbecdee0be21cec61bd380627cede892c029b8ae9d343a70e548fd34) | 6310880 | 100 shares; pool TVL 100, liquid 100 |
| 2 | Admin sets offer from underwriting output | `set_offer` | admin | [`91d824182a70e98e47cf8f8c2feccabb208bf8b8f1a587e2366e72a697fa3997`](https://stellar.expert/explorer/testnet/tx/91d824182a70e98e47cf8f8c2feccabb208bf8b8f1a587e2366e72a697fa3997) | 6310883 | limit 69 USDC, factor 10,535 bps, split 1,025 bps, expiry 6315880, score 95 — asserted equal to CLI output |
| 3 | Merchant accepts 50 USDC advance | `accept_advance` | merchant | [`38aae061c889980ddc3a5e13c0f7568984cec10c147e63357a32ef9d54d6ab2c`](https://stellar.expert/explorer/testnet/tx/38aae061c889980ddc3a5e13c0f7568984cec10c147e63357a32ef9d54d6ab2c) | 6310885 | advance #2; principal 50, owed 52.675; pool cash 50, receivable 52.675, TVL 102.675 |
| 4 | Checkout sale 1 — customer pays 10 USDC | `pay` | customer | [`3f465d3349c1a987607e522927ed6236cbdbfbc79e5a5db3f64b35a58a150d54`](https://stellar.expert/explorer/testnet/tx/3f465d3349c1a987607e522927ed6236cbdbfbc79e5a5db3f64b35a58a150d54) | 6310887 | repaid 1.025 pool / 8.975 merchant; owed 51.650 |
| 5 | Checkout sale 2 — customer pays 10 USDC | `pay` | customer | [`78aefcacb2e7692da6e536385cf5e17c643e7a1de311408eee8284a385f974bb`](https://stellar.expert/explorer/testnet/tx/78aefcacb2e7692da6e536385cf5e17c643e7a1de311408eee8284a385f974bb) | 6310889 | repaid 1.025 pool / 8.975 merchant; owed **50.625** |

**Live state after P2:** pool `total_assets = 102.675` (cash 52.05 + receivable 50.625), `total_shares = 100`, `utilization_bps = 4,930` (49.3% vs 80% cap); advance #2 `principal = 50`, `owed = 50.625`; LP shares 100; merchant USDC 532.95; customer 0. The advance is intentionally left open so the app renders live state. P1 already proved repayment to zero and LP withdrawal.

### App deployment (Vercel)

| Field | Value |
|---|---|
| Project | `restock-stellar-orbit` (Next.js 16.5.3, App Router, no UI dependencies) |
| Production URL | <https://restock-stellar-orbit.vercel.app> |
| Deployment | `dpl_JXeVwoYyJNfe36oFkPHP37574Edd` |
| Pages | `/`, `/merchant`, `/lender`, `/judge`, `/proof` — all 200, live Soroban RPC reads with recorded-snapshot fallback |
| Keys in app | none — read-only console; proof snapshot bundled at build by `scripts/build-snapshot.mjs` |
| Smoke output | [`deploy/app-smoke.txt`](./deploy/app-smoke.txt) (5/5 pages) |

## Verification

- **Unit tests:** `cargo test --workspace` → **29 passed, 0 failed** (log: [`deploy/test.log`](./deploy/test.log)). Covers share math (first deposit, NAV for later LPs, floor rounding), deposit/withdraw, advance disbursement and `owed = principal × factor`, atomic sale split, split capped by `owed` then stopping, no-advance pass-through, partial/full repay, utilization cap (exact 8,000 bps boundary, lowered cap, 0 bps), double-accept block, offer consumption, admin guards, auth requirement (`deposit` requires LP auth), events, and the `total_assets = cash + receivable` invariant across the lifecycle. Refusal/guard errors covered: `OfferExpired`, `NoOffer`, `OverLimit`, `InsufficientLiquidity` (cash and utilization), `AdvanceActive`, `NoActiveAdvance`, `InvalidAmount`, `InvalidFactor`, `SplitTooHigh`, `InvalidExpiry`, `InvalidUtilization`, `Unauthorized`.
- **Property tests (P3):** `CARGO_BUILD_JOBS=1 cargo test --workspace` → **29 unit + 3 proptests passed, 0 failed** (log: [`deploy/test-p3.log`](./deploy/test-p3.log)); proptest 1.12, 24 cases per property = 72 generated scenarios in `contracts/restock-pool/tests/invariants.rs`. Properties: (1) random action sequences (`set_offer`/`deposit`/`withdraw`/`accept_advance`/`pay`/`repay`) preserve `total_assets == cash + receivable`, `receivable == owed >= 0`, LP share sum, USDC conservation across LP1+LP2+merchant+customer+pool, `repaid <= sale`, split stopping at zero, NAV share math and bounded withdrawals; (2) accepted advances never breach `max_utilization_bps` and cap/limit/cash violations are rejected with state unchanged; (3) withdrawals pay at most pro-rata NAV and never exceed pool cash.
- **CI (P3):** [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) runs Rust tests (`CARGO_BUILD_JOBS=1`), Node underwriting tests and `npm run build`; YAML validated, all three commands pass locally, no secrets.
- **Underwriting unit tests:** `node --test scripts/underwriting.test.mjs` → **11 passed, 0 failed** (formula, seeded score 94.99→95, limit 69, factor 10,535, split 1,025, pool cap, insufficient history, low score, over-utilization, empty/unknown pool, text report).
- **P1 verification:** `node scripts/verify-p1.mjs` → **21/21 checks passed**: local wasm SHA-256 matches the recorded wasm hash, all 15 recorded P1 transactions (upload, deploy, 6 funding, 6 flow) are `successful` on testnet, `admin()`/`usdc()` match, P1 recorded final_state ended empty, and live invariants hold (`total_assets = USDC cash + total_receivable`, utilization formula + cap, share/asset invariant).
- **Full verification:** `npm run verify` → **36/36 checks passed** (21 P1 + 8 P2 + underwriting unit tests + Rust test log + 5 app pages; log: [`deploy/verify.txt`](./deploy/verify.txt), summary: [`deploy/verify-summary.json`](./deploy/verify-summary.json)). P2 checks: 5/5 flow txs successful, 27/27 seeded sales successful, underwriting recomputed from Horizon matches recorded offer and on-chain `set_offer`, live pool invariant, utilization, recorded final_state, LP shares, active advance.
- **Wasm build:** `STELLAR_CLI_VERSION=30.1.0 cargo build --target wasm32v1-none --release -p restock-pool` (log: [`deploy/build-wasm.log`](./deploy/build-wasm.log)); `stellar contract build` is the canonical equivalent (see tooling note).
- **Logs:** [`deploy/funding.log`](./deploy/funding.log) (friendbot, trustlines, DEX USDC purchases), [`deploy/deploy.log`](./deploy/deploy.log) (wasm upload + deploy), [`deploy/demo.log`](./deploy/demo.log), [`deploy/seed-demo.log`](./deploy/seed-demo.log), [`deploy/underwrite.txt`](./deploy/underwrite.txt) / [`.json`](./deploy/underwrite.json), [`deploy/underwrite-refused.txt`](./deploy/underwrite-refused.txt), [`deploy/test.log`](./deploy/test.log), [`deploy/test-p3.log`](./deploy/test-p3.log), [`deploy/build-wasm.log`](./deploy/build-wasm.log), [`deploy/verify.txt`](./deploy/verify.txt), [`deploy/verify-summary.json`](./deploy/verify-summary.json), [`deploy/app-smoke.txt`](./deploy/app-smoke.txt).

## Tooling note (honest)

The prebuilt Stellar CLI binaries (v25–v30.1.0) require **glibc ≥ 2.34**; this host runs Ubuntu 20.04 / glibc 2.31, so the CLI binary cannot execute here. Deploy and demo therefore use Node 22 + `@stellar/stellar-sdk 17.4.0` (`scripts/deploy-testnet.mjs`, `scripts/demo-p1.mjs`, `scripts/verify-p1.mjs`), performing the exact same operations the CLI wraps: `uploadContractWasm`, `createCustomContract` with constructor args, `invokeContractFunction`, plus classic `changeTrust` / `pathPaymentStrictReceive` via Horizon. On a host with glibc ≥ 2.34 the equivalent CLI commands are `stellar contract build` and `stellar contract deploy --wasm target/wasm32v1-none/release/restock_pool.wasm --network testnet -- --admin <G...> --usdc <C...>`.

Because `stellar contract build` cannot run here, the wasm was built with its version marker set explicitly (`STELLAR_CLI_VERSION=30.1.0`); the CLI's post-build spec shaking step is not applied. This only affects the contract spec size/hash, not behaviour. Also note the first build needs `CARGO_BUILD_JOBS=1` on this 2-core / 1 GB box to avoid memory pressure.

## Reproduce

```bash
# 1. tests + wasm (first build is slow on a small box)
CARGO_BUILD_JOBS=1 cargo test --workspace
STELLAR_CLI_VERSION=30.1.0 CARGO_BUILD_JOBS=1 cargo build --target wasm32v1-none --release -p restock-pool

# 2. deploy (keys go to .keys/testnet.json, gitignored; writes deployments/testnet.json)
npm install
REDEPLOY=1 node scripts/deploy-testnet.mjs

# 3. run the P1 demo loop and verify every hash
node scripts/demo-p1.mjs
node scripts/verify-p1.mjs

# 4. P2: seed 27 sales, underwrite, set offer from output, advance, checkout sales
npm run seed
npm run underwrite            # re-run CLI directly (writes deploy/underwrite.*)
npm run verify                # P1 + P2 + underwriting tests + app smoke
npm run dev                   # http://localhost:3000 → /judge
```
