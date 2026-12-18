# Restock

**Working capital for Stellar merchants, repaid automatically at checkout.**

> Restock gives Stellar merchants a USDC cash advance underwritten from their on-chain sales and repaid automatically at checkout — every sale pays the lender first, then the merchant.

Built for **Stellar Hacks: Full Orbit** (DoraHacks, Stellar Development Foundation) · Deadline 2026-12-29 20:00 UTC.

## Live demo — Phase 3 complete

**App:** <https://restock-stellar-orbit.vercel.app> · **Judge console:** <https://restock-stellar-orbit.vercel.app/judge> · **Merchant:** [/merchant](https://restock-stellar-orbit.vercel.app/merchant) · **Lender:** [/lender](https://restock-stellar-orbit.vercel.app/lender) · **Raw proof:** [/proof](https://restock-stellar-orbit.vercel.app/proof)

The `RestockPool` Soroban contract is deployed on Stellar testnet and has executed the full credit loop with **Circle testnet USDC**. Phase 2 added transparent underwriting from Horizon, 27 seeded on-chain sales, a live partially repaid advance, and a Next.js console that renders live contract state. Phase 3 adds property-based accounting invariants, GitHub Actions CI, [`JUDGE.md`](./JUDGE.md), [`llms.txt`](./llms.txt) and a tracked-file secret scan.

**CI:** [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) runs Rust tests (`CARGO_BUILD_JOBS=1`), Node underwriting tests and the Next.js production build on push/PR with no deploy or network secrets. All three commands pass locally (see [`deploy/test-p3.log`](./deploy/test-p3.log) and the run summary below); the Actions badge appears once the repository is public.

| Item | Value |
|---|---|
| **Contract ID** | `CBIXECMVTZID6OOQUAJI5YLD632JHJTERHBOQ7UVDMVM7DFY6DED36XH` |
| **Wasm SHA-256** | `90b4ca3689ec295220d940ba912d0403ecf278e45564ae8ce847577f7d4bbc00` |
| **Asset** | Circle testnet USDC SAC `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` (`USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`, 7 decimals) |
| **P1 loop** | LP deposit 100 USDC → offer (limit 60, factor 1.10×, split 10%) → advance 50 USDC (owed 55) → 10 USDC sale split (1 pool / 9 merchant) → repay 54 → LP withdraws 105 USDC (pool empty) |
| **P2 live state** | 27 seeded sales (460 USDC, 9 payers) → underwriting score **95/100** → offer limit **69 USDC**, factor **1.0535×**, split **10.25%** → LP deposits 100 USDC → merchant draws 50 USDC (owed 52.675) → two 10 USDC sales split 1.025 pool / 8.975 merchant → **owed 50.625 USDC**, pool TVL **102.675 USDC** (52.05 liquid + 50.625 receivable), utilization 49.3% |
| **Tests** | 29 Rust unit tests + 3 proptests (24 cases each = 72 generated scenarios) + 11 Node underwriting tests, all passing (`cargo test --workspace` → 32 test functions passed; log: [`deploy/test-p3.log`](./deploy/test-p3.log)) |
| **On-chain verification** | `npm run verify` → **36/36 checks passed** (21 P1, 8 P2, underwriting recompute, tests, 5 app pages); raw output on [`/proof`](https://restock-stellar-orbit.vercel.app/proof) and in [`deploy/verify.txt`](./deploy/verify.txt) |
| **Proof / records** | [`JUDGE.md`](./JUDGE.md) · [`llms.txt`](./llms.txt) · [`DEPLOYMENTS.md`](./DEPLOYMENTS.md) · [`deployments/testnet.json`](./deployments/testnet.json) · [`deployments/app.json`](./deployments/app.json) · [`deploy/underwrite.txt`](./deploy/underwrite.txt) · [`deploy/underwrite-refused.txt`](./deploy/underwrite-refused.txt) |

**P3 status:** property/fuzz invariants added (`contracts/restock-pool/tests/invariants.rs`, `proptest 1.12`, 24 cases per property), CI workflow added (validated YAML; all jobs pass locally), `JUDGE.md` + `llms.txt` added, tracked-file secret scan clean (`.keys/` gitignored; only `.env.example` tracked — [`deploy/secret-scan.txt`](./deploy/secret-scan.txt)). **Still open (parent handles):** make repo public, DoraHacks BUIDL submission, optional interactive repay/withdraw UI (console is read-only today).

## What it does

1. **Underwrite** — `scripts/underwrite.mjs` reads the merchant's last 30/90 days of public USDC payments from Horizon (volume, payment count, unique payers, largest-payer concentration), computes a transparent 0–100 score, an advance offer and **explicit refusal reasons** (insufficient history, low score, over-utilization, empty pool). Output is saved as text + JSON under `deploy/`.
2. **Offer & advance** — the admin/underwriter sets an on-chain offer (`limit`, `factor_bps`, `split_bps`, `expires_ledger`, `score`) using the exact CLI output. The merchant accepts and receives testnet USDC from the LP pool; the contract records `owed = principal × factor_bps / 10_000`.
3. **Repay at the till** — each checkout sale calls `pay(customer, merchant, amount)` once. The contract pulls USDC from the customer and splits it atomically: `repaid = min(owed, amount × split_bps / 10_000)` to the pool, the rest to the merchant. When `owed = 0` the split stops and sales pass 100% to the merchant.
4. **Lenders** — LPs `deposit` USDC for shares minted at NAV (`total_assets / total_shares`) and `withdraw` shares for their NAV value, limited by available liquidity. Advances are capped at `max_utilization_bps` (default 8,000 = 80%).
5. **Prove it** — every step is a testnet transaction with a hash; `/judge` renders the proof table from `deployments/testnet.json`, `/proof` shows raw verify + underwriting output, and `npm run verify` re-checks everything against testnet and curls the live app.

## Underwriting v1 (transparent heuristic)

From the last 30/90 days of Circle testnet USDC **classic payments** to the merchant (self-payments excluded):

```
score (0–100) = 30·min(V30/500, 1) + 25·min(N30/25, 1) + 25·min(U30/8, 1) + 20·(1 − C)
refuse if V30 < 80 USDC, N30 < 3, U30 < 3, or score < 40
            (plus OVER_UTILIZATION when pool utilization ≥ cap, POOL_LIQUIDITY when pool cannot fund ≥ 1 USDC,
             and ACTIVE/OFFER rules enforced on-chain)
limit       = min(0.30·V30, 0.15·V90, 0.80·pool_available_liquidity), floored to 0.01 USDC
factor_bps  = 10,500 + (100 − score) × 7        → 1.05×–1.12× total repayment
split_bps   =  1,000 + (100 − score) × 5        → 10%–15% of every checkout sale
score sent on-chain = round(score)
```

`V30/N30/U30` = 30-day volume / payment count / unique payers; `C` = largest payer's share of `V30` (treated as 100% when there is no volume so an empty merchant gets no diversification points). Seeded testnet sales share one day because Horizon cannot be backdated, so v1 does not measure day-to-day consistency; production adds a 90-day consistency term. The formula and thresholds live in [`scripts/underwriting.mjs`](./scripts/underwriting.mjs) and are unit-tested in [`scripts/underwriting.test.mjs`](./scripts/underwriting.test.mjs).

**Sample run (approved demo merchant, contract deployed in P1):** [`deploy/underwrite.txt`](./deploy/underwrite.txt)

```
$ npm run underwrite
Restock underwriting — v1 transparent merchant score
merchant:   GAGZMASJRHO52J4QMOTMC57THQTVB6HMNFDFQE5FU7COFJMTZB7XEFSK
decision:   APPROVED

Score: 95.0 / 100  (on-chain offer score: 95)
   27.6 / 30  30-day USDC sales volume — 460.00 USDC vs 500 USDC full score
     25 / 25  30-day payment count — 27 payment(s) vs 25 full score
     25 / 25  Unique paying customers — 9 payer(s) vs 8 full score
   17.4 / 20  Payer concentration — largest payer is 13% of 30-day volume

Offer
  limit:            69.00 USDC  [90-day volume (0.15 × V90)]
  factor:           10535 bps (1.0535x; total fee 5.35%)
  repayment split:  1025 bps (10.25% of every sale)
  score:            95
  expires_ledger:   6315880
  pool:             TVL 100.00 USDC, available 100.00, receivable 0.00, utilization 0.0% / 80.0% max

Refusal reasons: none
```

**Refusal run (fresh account, no sales history):** [`deploy/underwrite-refused.txt`](./deploy/underwrite-refused.txt)

```
decision:   REFUSED
Refusal reasons:
  - [INSUFFICIENT_HISTORY] 30-day USDC sales volume is 0.00 USDC; minimum is 80.00 USDC.
  - [INSUFFICIENT_HISTORY] Only 0 USDC sale payment(s) in the last 30 days; minimum is 3.
  - [INSUFFICIENT_HISTORY] Only 0 unique paying customer(s) in the last 30 days; minimum is 3.
  - [LOW_SCORE] Underwriting score 0/100 (rounded 0) is below the 40 minimum.
```

Over-utilization, empty-pool and pool-cap refusals are covered by the unit tests (a strong merchant with 10 USDC cash / 90 receivable → `OVER_UTILIZATION`; liquidity caps the limit to 80% of cash; unknown RPC pool → `POOL_STATE_UNAVAILABLE`).

## Proof table (Stellar testnet)

All links go to `stellar.expert/explorer/testnet/tx/…`. Complete records with every input/result/balance: [`deployments/testnet.json`](./deployments/testnet.json) and [`DEPLOYMENTS.md`](./DEPLOYMENTS.md).

### Phase 2 — seeded sales, underwriting, live advance

| # | Step | Contract fn | Tx hash | Ledger | Result |
|---|---|---|---|---|---|
| 0 | 27 seeded sales from 9 customer accounts | classic `payment` | e.g. `cc463ede…` … (27 hashes in `deployments/testnet.json` `p2.sales`) | 6310853–6310879 | 460.00 USDC to merchant; 9 unique payers |
| 1 | LP deposits 100 USDC | `deposit` | [`e5df455fbbecdee0be21cec61bd380627cede892c029b8ae9d343a70e548fd34`](https://stellar.expert/explorer/testnet/tx/e5df455fbbecdee0be21cec61bd380627cede892c029b8ae9d343a70e548fd34) | 6310880 | 100 shares minted; TVL 100 USDC |
| 2 | Admin sets offer from underwriting (limit 69, factor 10535 bps, split 1025 bps, score 95) | `set_offer` | [`91d824182a70e98e47cf8f8c2feccabb208bf8b8f1a587e2366e72a697fa3997`](https://stellar.expert/explorer/testnet/tx/91d824182a70e98e47cf8f8c2feccabb208bf8b8f1a587e2366e72a697fa3997) | 6310883 | offer stored, matches CLI output |
| 3 | Merchant accepts 50 USDC advance | `accept_advance` | [`38aae061c889980ddc3a5e13c0f7568984cec10c147e63357a32ef9d54d6ab2c`](https://stellar.expert/explorer/testnet/tx/38aae061c889980ddc3a5e13c0f7568984cec10c147e63357a32ef9d54d6ab2c) | 6310885 | advance #2, principal 50, owed 52.675; pool cash 50, receivable 52.675 |
| 4 | Checkout sale 1 — customer pays 10 USDC | `pay` | [`3f465d3349c1a987607e522927ed6236cbdbfbc79e5a5db3f64b35a58a150d54`](https://stellar.expert/explorer/testnet/tx/3f465d3349c1a987607e522927ed6236cbdbfbc79e5a5db3f64b35a58a150d54) | 6310887 | repaid 1.025 pool / 8.975 merchant; owed 51.65 |
| 5 | Checkout sale 2 — customer pays 10 USDC | `pay` | [`78aefcacb2e7692da6e536385cf5e17c643e7a1de311408eee8284a385f974bb`](https://stellar.expert/explorer/testnet/tx/78aefcacb2e7692da6e536385cf5e17c643e7a1de311408eee8284a385f974bb) | 6310889 | repaid 1.025 pool / 8.975 merchant; owed **50.625** |
| — | Refusal scan: fresh merchant `GATWZFF4…PJ6L` (no history) | off-chain | — | — | `REFUSED`: INSUFFICIENT_HISTORY ×3 + LOW_SCORE |

### Phase 1 — full lifecycle

| # | Step | Contract fn | Tx hash | Ledger | Result |
|---|---|---|---|---|---|
| 1 | LP deposits 100 USDC | `deposit` | [`a718ca1e5f689c51807bb225e5443e5348577be61719d2c128b0d96dd275c864`](https://stellar.expert/explorer/testnet/tx/a718ca1e5f689c51807bb225e5443e5348577be61719d2c128b0d96dd275c864) | 6309935 | 100 shares; TVL 100 |
| 2 | Admin sets offer (limit 60, factor 1.10×, split 10%, score 82) | `set_offer` | [`cb30ec4270ad8b1ec94c92ff1415cff151d906ad6d1434c97e30ad4d4eb82449`](https://stellar.expert/explorer/testnet/tx/cb30ec4270ad8b1ec94c92ff1415cff151d906ad6d1434c97e30ad4d4eb82449) | 6309937 | offer stored |
| 3 | Merchant accepts 50 USDC | `accept_advance` | [`67db6c6c81297681df28989885817c5023c54df26b9401b09088a4b1934de6e6`](https://stellar.expert/explorer/testnet/tx/67db6c6c81297681df28989885817c5023c54df26b9401b09088a4b1934de6e6) | 6309939 | advance #1, owed 55 |
| 4 | Customer pays 10 USDC | `pay` | [`fd99e6e772dda78e8243446cc8756f1b9fe0231ab6bcf3b5fd3025d92d1d3ae2`](https://stellar.expert/explorer/testnet/tx/fd99e6e772dda78e8243446cc8756f1b9fe0231ab6bcf3b5fd3025d92d1d3ae2) | 6309941 | 1 pool / 9 merchant; owed 54 |
| 5 | Merchant repays 54 USDC | `repay` | [`774c4b1c4d95aeccdbb534f1fbebc450f7d617601c61b4ce10806aad638d6838`](https://stellar.expert/explorer/testnet/tx/774c4b1c4d95aeccdbb534f1fbebc450f7d617601c61b4ce10806aad638d6838) | 6309943 | owed 0; pool cash 105 |
| 6 | LP withdraws 100 shares for 105 USDC | `withdraw` | [`036e1f310a54e56b889a7a4b3ce9eea357c3bb95f0c7237315db985642de0710`](https://stellar.expert/explorer/testnet/tx/036e1f310a54e56b889a7a4b3ce9eea357c3bb95f0c7237315db985642de0710) | 6309945 | 105 USDC paid (100 + 5 fee); pool empty |

Deploy: wasm upload [`8a20dba1…`](https://stellar.expert/explorer/testnet/tx/8a20dba1b6bb926bbda91c33afeeda089c7b6749f4258e06ba935edd4b4d7101) (ledger 6309924), create contract [`6cae34ee…`](https://stellar.expert/explorer/testnet/tx/6cae34ee00473e81f5c5298fbed31f6b38a3d22f1dd3195bb408102a41e6826d) (ledger 6309925). P2 runs on the same contract after P1 ended with an empty pool.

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

## App (Next.js 16, App Router, no UI dependencies)

The console is a **read-only** demo: it holds no keys and sends no transactions. It reads live `pool_state`, `advance_state`, `offer`, `shares_of` and token balances from Soroban RPC on the server (15s cache) and falls back to the recorded `p2.final_state` if RPC is unavailable. Proof tables are generated from `deployments/testnet.json`; raw verify/underwriting output is bundled from `deploy/` by `scripts/build-snapshot.mjs`.

| Route | What it shows |
|---|---|
| `/` | Pitch, live pool/advance/score stats, four-step flow, honest limits |
| `/merchant` | Live advance (owed, repaid %, factor/split), underwriting score breakdown, sales history (27 Horizon payments with tx links), offer → accept timeline, refusal path, interactive draw/checkout split preview |
| `/lender` | Pool TVL, liquid vs receivable, utilization cap, NAV/share price, LP position, deposit/withdraw instructions + preview calculator |
| `/judge` | Proof table generated from `deployments/testnet.json`: contract, wasm, deploy tx, P2 + P1 flow txs, 27 seeded sales, underwriting vs on-chain offer, refusal, tests, verify counts |
| `/proof` | Raw `deploy/verify.txt`, approved + refused underwriting output, test/seed log tails |

## Layout

```
contracts/restock-pool/      # Soroban contract (src/lib.rs) + 29 unit tests (src/test.rs)
  tests/invariants.rs        # 3 proptest properties (24 cases each) over random action sequences
scripts/
  underwriting.mjs           # pure score/offer/refusal engine + Horizon reader + text renderer
  underwrite.mjs             # CLI: npm run underwrite [-- --merchant G...]
  underwriting.test.mjs      # 11 node:test unit tests
  seed-demo.mjs              # npm run seed: 9 payers, 27 real USDC sales, P2 on-chain loop
  verify.mjs                 # npm run verify: P1 re-check + P2 checks + unit tests + app smoke
  verify-p1.mjs              # P1 verification (wasm hash, 15 txs, live invariants)
  build-snapshot.mjs         # bundles deployment + deploy/* artifacts into app/lib/snapshot.json
  lib.mjs, deploy-testnet.mjs, demo-p1.mjs
app/                         # Next.js 16 App Router console (plain CSS, dark theme)
  lib/chain.js, format.js, snapshot.json
  components/                # Header, TxLink, AddrLink, read-only simulators
  page.js, merchant/, lender/, judge/, proof/
deployments/testnet.json     # contract, accounts, funding, P1 flow, P2 sales/flow/underwriting/final_state
deployments/app.json         # Vercel project + production URL
deploy/                      # logs, verify.txt, underwrite*.txt/json, verify-summary.json, test-p3.log
.github/workflows/ci.yml     # CI: Rust tests (CARGO_BUILD_JOBS=1), Node tests, Next.js build
DEPLOYMENTS.md               # P1 + P2 deployment record
JUDGE.md                     # judge guide: everything-is-real proof table, tx hashes, limits
llms.txt                     # short machine-readable summary with links
SELECTION.md                 # decision doc: market, competitor scan, 3-phase plan
```

## How to run

Prerequisites: Node 22+, npm, Rust 1.84+ with `wasm32v1-none` target, and (optionally) Stellar CLI 30.x on a host with glibc ≥ 2.34.

```bash
npm install

# 0. tests (same commands as CI)
CARGO_BUILD_JOBS=1 cargo test --workspace   # 29 unit + 3 proptests (24 cases each) → 32 passed
node --test scripts/underwriting.test.mjs   # 11 passed
npm run build                               # Next.js production build (includes snapshot prebuild)

# 1. local app (reads live testnet state from Soroban RPC)
npm run dev                  # http://localhost:3000  → /judge for the 60-second path
npm run build && npm start   # production build

# 2. underwriting CLI (writes deploy/underwrite.txt + .json)
npm run underwrite
npm run underwrite -- --merchant <G...> --out-prefix deploy/underwrite-custom
npm run test:underwriting    # 11 unit tests

# 3. verify everything against testnet + smoke-test the live app
npm run verify               # uses deployments/app.json URL; override with APP_URL=http://localhost:3000
npm run verify:p1            # P1-only re-check (wasm hash, txs, live invariants)

# 4. reproduce the on-chain demo from scratch (testnet only)
rustup target add wasm32v1-none
CARGO_BUILD_JOBS=1 cargo test --workspace
STELLAR_CLI_VERSION=30.1.0 CARGO_BUILD_JOBS=1 cargo build --target wasm32v1-none --release -p restock-pool
npm run deploy:testnet       # generates .keys/testnet.json (gitignored), writes deployments/testnet.json
npm run demo:p1              # P1 loop: deposit → offer → advance → split → repay → withdraw
npm run seed                 # P2: seed 27 sales from 9 payers, underwrite, offer, advance, 2 checkout sales
npm run verify
```

**Why Node scripts instead of `stellar contract deploy`?** The prebuilt Stellar CLI v30.1.0 binary requires glibc ≥ 2.34 and the build host is Ubuntu 20.04 (glibc 2.31). The scripts call the same Soroban host functions through `@stellar/stellar-sdk 17.4.0` (upload wasm, create contract with constructor args, invoke). Details in [`DEPLOYMENTS.md`](./DEPLOYMENTS.md#tooling-note-honest).

**Redeploy the app to Vercel:** `npx vercel@latest deploy . --prod --yes --project restock-stellar-orbit --token $VERCEL_TOKEN` (if Vercel blocks a git commit-author check, deploy from a copy without `.git`; the production alias stays `https://restock-stellar-orbit.vercel.app`).

## Honest limits (P3)

- **Testnet only**, Circle testnet USDC; demo signer keys live in the gitignored `.keys/` directory (`.keys/testnet.json`, `.keys/demo-accounts.json`) and are never committed or shipped to the browser. The web console is read-only and holds no keys.
- **Underwriting is a transparent heuristic**, not a credit bureau: it uses only public Horizon USDC classic payments and does not measure refunds, chargebacks or off-chain sales. Seeded history is compressed into one day, so v1 does not score day-to-day consistency.
- **Revenue diversion is possible** if a merchant routes sales around the Restock checkout; advances are capped at 30% of trailing sales and short-dated, but production needs a collection account/revenue covenant. This is the #1 limitation.
- **No fiat, no KYC, no legal agreement**; hackathon prototype, not a licensed lending product. No oracle or multi-asset normalization in v1.
- **Utilization cap nuance:** `max_utilization_bps` gates new advances. LP withdrawals are limited by available cash and can raise the receivable/assets ratio above the cap; no new advance is accepted until utilization is back within the cap.
- **P2 leaves the demo advance open** (owed 50.625 USDC) so the app shows live state. Full repayment to zero and LP withdraw were proven in P1, and are covered by the Rust tests. The console is read-only: write actions run through the scripts, and interactive repay/withdraw buttons were not built.
- **CI** is configured in `.github/workflows/ci.yml`; its three commands pass locally. GitHub Actions run history starts once the repository is public.

## Hackathon

- Hackathon: <https://dorahacks.io/hackathon/stellar-hacks-full-orbit>
- Judging: Working product 30 · Innovation 25 · Market fit 25 · Code quality 20
- Closest prior art: Sash (unlisted, merchant credit with a demo token), LCRD Stellar (wallet credit score), OrbitAjo (ajo-payout credit). Restock differentiates on real Circle USDC, Horizon-driven underwriting with explicit refusals, and pooled LP shares with a utilization cap.

License: MIT
