# Restock — project selection for Stellar Hacks: Full Orbit

**Decision date:** 2026-12-17 · **Status:** selection locked, pre-build (no contracts written yet)
**Hackathon:** Stellar Hacks: Full Orbit — DoraHacks slug [`stellar-hacks-full-orbit`](https://dorahacks.io/hackathon/stellar-hacks-full-orbit) (hosted by Stellar Development Foundation)
**Deadline:** 2026-12-29 20:00 UTC (2026-12-30 01:30 IST) · **Prize pool:** $10,000 · **Team:** one engineer + AI agents, ~2–4 focused days
**Repo:** `https://github.com/gopanihitansh5-collab/stellar-orbit` (private while building; **must be made public before submission**)

> **One-line pitch:** **Restock gives Stellar merchants a USDC cash advance underwritten from their on-chain sales and repaid automatically at checkout — every sale pays the lender first, then the merchant.**

**Decision:** build **Restock**. Expected judge score if executed: **~91/100** (Working product 28, Innovation 21, Market fit 24, Code quality 18). It is the only shortlisted idea with **zero dedicated competitors in the 320-build field**, a proven real-world finance model, fully real testnet USDC flows, and no dependency on external APIs or protocol integrations we do not control.

---

## 1. Hackathon snapshot (what is being scored)

| Item | Detail |
|---|---|
| Deadline | 2026-12-29 20:00 UTC (DoraHacks page; 2026-12-30 01:30 IST) |
| Eligibility window | Work done during the submission period (from 2026-12-14); repo created 2026-12-17, so everything in it counts |
| Submission requirements | Public GitHub/GitLab/Bitbucket repo + README (what / who / how to run); something running on Stellar testnet or mainnet with contract IDs or tx hashes; clear run instructions or live link. No demo video required. |
| Judging | **Working product 30** (“Does it build, run and do what your README says?”) · **Innovation 25** (“new for Stellar, or a real twist on a known idea?”) · **Market fit 25** (“who is it for, would they actually use it?”) · **Code quality 20** (“would another developer trust it and build on it?”) |
| Judge guidance | “Anything the judges can’t confirm counts as not done, so be upfront about what’s finished.” Ties go to the higher Working product score. |
| Links | [Detail](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail) · [Builds](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/build) · [Ideas](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/ideas) · [Resources](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/resources) · [Rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules) |

**2026 context used in the pitch (from the Detail page):** RWA on Stellar grew from ~$785M to >$5B; monthly payment volume grew from $1.8B (Jan) to $18.5B (Oct); USDC/USDT0/EURC rails, x402/MPP and smart accounts are live. The network’s core strength is payments, which is why a merchant-credit product fits the ecosystem’s actual users.

---

## 2. Competitor scan: what 320 builds already look like

**Method (2026-12-17).** The live DoraHacks build page is behind AWS WAF (browser hit “Let’s confirm you are human”; direct requests got HTTP 405/WAF). I pulled the complete build list from the public mirror [StellarLight → Stellar Hacks: Full Orbit](https://stellarlight.xyz/hackathons/stellar-hacks-full-orbit), which embeds all **320 build records** in its Next.js flight payload. I parsed every record (name, repo, blurb, links, track, contract count) and saved it to `/home/ubuntu/hermes-work/stellar-orbit/scout/builds.json` (and `builds_compact.txt`). I then spot-checked READMEs/repos via the GitHub API and searched GitHub + the Stellar ecosystem DB (`lumenloop/stellar-ecosystem-db`, 981 projects) for prior art and unlisted recent submissions.

**Field size:** 320 build cards (319–320 on DoraHacks; numbers move as entries arrive). 313 link to GitHub, 7 to GitLab/Bitbucket/other; 197 have a demo link; 112 have a video. Counts below are keyword hits on name + blurb, so they overlap (one build can be a policy vault, an x402 gateway and an escrow at once).

### 2.1 Saturation map

| Category | Hit count (of 320) | Representative builds | Verdict |
|---|---:|---|---|
| Agent wallets / spend policies / guardrails | **112** (140 mention “agent”) | 15× OrbitGuard, 4× BellVault, Leash, Rein, Bridle, SpendGuard, AgentVault, AgentTab | Saturated; explicitly the “agent wallet with real limits” idea everyone built |
| x402 / MPP gateways, paid APIs, paywalls | **66** | Tollbooth 402, Orbit402, OrbitGate, AgentTill, Stellar402, MeterGate | Saturated; “already built a lot” list |
| Escrow / milestone / bounty | **76** | 8× OrbitEscrow, Holdfast, Pacta, Reddo, DeliverLock | Saturated; generic escrow is a commodity here |
| Invoices / payment links / splits / billing | **64** | 6× OrbitSplit, OrbitInvoice, SettleLink, Standing, Sidereal | Saturated |
| Receipts / proof / verification / scanners | **93** | OrbitReceipt, ProofPay, Soroban Sentinel/Shield, StellarOS, Readback | Saturated “verification layer” pattern |
| Post-quantum ML-DSA vaults/accounts | **24** | 4× BellVault, Lifeboat, Bellwether, BellGuard, QuantumVault, Lattis | Crowded |
| Muxed / per-invoice deposit addresses | **20** | MuxFlow, MuxInvoice, MuxPay, Counterfoil, Letterbox, Quay | Crowded late-2026 pattern |
| Ajo / arisan / rotating savings | **16–19** | AjoCircle, ArisanStellar, OrbitAjo, ArisanChain, Arisan Orbit | Crowded (especially Indonesia-focused) |
| Passkey / smart-account wallets | **13–22** | Klyro, War of Captains, Hardbound, Lifeboat, Letterbox | Crowded |
| Oracles / price guards | **12** | MedianGuard, CrossCheck, Stellar Price Guard, DepegGuard, StockLens | Crowded mild idea; 3+ strong entries |
| Games | **14** | Pixel Tavern, Orbit Merge, War of Captains, WardChain | Present; not a defensible fit for us |
| Cross-chain (CCTP / LayerZero / Axelar) | **4–12** | OrbitKit (CCTP SDK, 11 recorded testnet deposits), Trato, Nairarail | OrbitKit is very strong; avoid head-on |
| Confidential / ZK / privacy | **4** | XRayVault, VEIL-30 (PQ+ZK clearinghouse), NeonZK, Meridio | Thin in the field, but see 2.3 |
| Fleet upgrade / CAP-85 | **2** (1 dedicated) | FleetSafe (control plane + canary + rollback, live demo + video); AegisPQ mentions it | One strong incumbent |
| **Merchant working capital / revenue-based advance** | **0** | — | **Open in the 320** |
| Yield router (DeFindex / Blend / Spectra) | **0–2** | Constella (savings), CrossCheck (lending oracle) are the only DeFi-adjacent builds | Open in the 320; one prior repo outside |
| Stellar Registry verified source | **0** | — | Public good + CLI already exist; excluded by brief (“not another … registry”) |
| CLI checkout plugin for x402/MPP | **0** | — | Already exists as an official plugin (`JosueBrenes/stellar-agent-pay`) |
| Inheritance / dead-man switch | **0** | — | Open in the 320; unlisted competitor appeared Dec 15 (see 2.3) |

### 2.2 Duplicate names (the field is highly copycat)

`OrbitGuard` ×15 · `OrbitEscrow` ×8 · `OrbitPay` ×7 · `OrbitSplit` ×6 · `OrbitReceipt` ×4 · `BellVault` ×4 · `OrbitPay Agent` ×3 · `OrbitGate` ×3 · `OrbitLens` ×2 · `Soroban Sentinel` ×2 · `Orbit Receipts` ×2 · `AgentTab` ×2 · `Holdfast` ×2 · `Leash` ×2 · `BellGuard` ×2 · `Rein` ×2 · `Soroban Shield` ×2.

### 2.3 Prior art outside the 320 (important — the field is still moving)

I also searched GitHub for Full Orbit repos not yet in the mirror (40 unlisted “Full Orbit” repos + 91 recent `stellar`/`soroban` repos created ≥ Dec 13) and checked prior Stellar hackathon projects. Findings that changed the decision:

| Repo (unlisted or prior) | What it is | Why it matters |
|---|---|---|
| [`eugenennamdi/Vire`](https://github.com/eugenennamdi/Vire) (Dec 14–15) | Confidential business treasury + CAP-84 muxed invoicing + OZ Confidential Tokens + auditor view + selective disclosure | Direct, elaborate competitor to a “confidential B2B treasury” pick — not yet in the 320, but likely to be submitted |
| [`34m0r/payslip`](https://github.com/34m0r/payslip) (HackMeridian 2026) | Confidential payroll on OZ Confidential Tokens v0.8 + SDK + Circle testnet USDC + provable payslip | Takes the “confidential payroll” idea off the table as an originality play |
| [`emarc99/sash`](https://github.com/emarc99/sash) (Dec 14–15) | Merchant credit desk: sale receipts unlock a ladder; advance is repaid from next sales; demo token `SASH`, single lender, NGN quote via Reflector | **Closest competitor to Restock**; validates the idea. Uses a demo asset rather than USDC, a receipt-count ladder rather than underwriting, and a single lender with no LP pool |
| [`Afar88/lattice-will`](https://github.com/Afar88/lattice-will) (Dec 15) | PQ vault with ML-DSA-65 owner/heir keys, silence timer, heir claims | Takes the inheritance / dead-man-switch pick off the table |
| [`galaxygaming9999-hub/navline`](https://github.com/galaxygaming9999-hub/navline) (Dec 15) | Borrow USDC against tokenized T-bill shares, NAV oracle + Blend v2 pool | Takes RWA lending off the table (and Mystic/Ascend already do it as funded companies) |
| [`dhnnnn/predictra`](https://github.com/dhnnnn/predictra) (Dec 15) | Prediction markets for hedging real-world risk | Adds to Sunnyfi + OrbitSpread already in the 320 |
| [`Maurezg7/domesticpay`](https://github.com/Maurezg7/domesticpay) (Dec 15) | USDC pay for domestic workers with advance repayment + credit passport | Adjacent but different user (wage advances, not merchant sales) |
| [`paul-motron/zitian`](https://github.com/paul-motron/zitian) (Oct 2026) | Non-custodial USDC yield aggregator across Blend and DeFindex | Prior art for the yield-router alternate |
| [`JosueBrenes/stellar-agent-pay`](https://github.com/JosueBrenes/stellar-agent-pay) | Official-listed CLI plugin for x402 paid resources under a spending policy | Kills the CLI-checkout-plugin idea |

**Conclusion:** the “obvious” 2026 ideas (agent policy vault, x402 gateway, escrow, invoice, receipt, PQ vault, muxed deposits, confidential payroll, RWA lending, prediction market, inheritance) are already claimed in the 320 or by unlisted Dec 14–15 repos. **Credit is the largest under-built lane**: only 1 of 320 builds touches credit at all (LCRD credit scoring; OrbitAjo borrows against an ajo payout), and no listed build finances merchants from their sales. Sash is the only direct merchant-credit competitor found, and it is outside the listed 320 and technically weaker on stablecoin realism, underwriting and two-sided liquidity.

---

## 3. Selection: candidates and rubric scores

Scores are **ex-ante judge-score estimates if executed as planned** (not claimed results). “Originality vs 320” and “Feasibility” are my 1–10 judgments; the four rubric columns sum to 100.

| Candidate | Working /30 | Innovation /25 | Market fit /25 | Code /20 | **Total** | Originality vs 320 /10 | Feasibility in 2–4 days /10 | Verifiability |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| **Restock — merchant working-capital advance** | 28 | 21 | 24 | 18 | **91** | 9 | 9 | Contract ID + full loop tx hashes + Horizon recompute |
| **Alt 1 — Confidential B2B treasury** (“Confide”): private USDC payouts/treasury on OZ Confidential Tokens, auditor view, selective disclosure | 27 | 20 | 22 | 17 | **86** | 7 (Vire unlisted + payslip prior) | 7 | OZ contract IDs + proof txs + auditor decrypt |
| **Alt 2 — Yield router** (“Route”): USDC routed between DeFindex vaults and Blend by live APY with risk labels | 22 | 19 | 22 | 17 | **80** | 8 (0 in 320; zitian prior) | 5 | Router contract + rebalance txs |
| Reserve — CAP-85 fleet upgrade control plane (“FleetOps”) | 26 | 17 | 16 | 18 | **77** | 5 (FleetSafe is strong) | 8 | Manager contract + one-tx fleet upgrade |
| Reserve — Smart-account inheritance / dead-man switch (“Continuity”) | 25 | 18 | 17 | 17 | **77** | 7 (lattice-will unlisted; Lifeboat adjacent) | 7 | Vault contract + claim/veto txs |
| Rejected — agent policy wallet, x402 gateway, escrow, invoice/split, receipt layer, PQ vault, muxed deposits, ajo, price guard, prediction market, confidential payroll, RWA lending | — | — | — | — | — | 1–3 | — | Saturated in the 320 or claimed by a strong/unlisted competitor |

**Why Restock wins.** It has the highest expected total because it is the only option that is simultaneously (a) open in the 320, (b) a real, proven financial product rather than a wrapper, (c) buildable end-to-end by us with no external API keys or third-party protocol integrations, and (d) verifiable by a judge with a browser, a contract ID and a list of tx hashes. Working product is the heaviest criterion (30) and ties break on it; Restock’s core loop is the least likely to be blocked by faucets, proof generation or another protocol’s testnet.

**Alternates (only if Restock is blocked at the idea level, not on a solvable bug):**

- **Alt 1 — Confidential B2B treasury.** Pitch: “Private USDC payouts for companies and DAOs, with an auditor view key and a selective-disclosure receipt.” Stack: OpenZeppelin Confidential Tokens v0.8 (Grumpkin commitments + UltraHonk proofs), the TypeScript SDK (register / deposit / merge / transfer / withdraw), compliant token + allowlist, auditor registry, selective disclosure, plus a small `PayoutBook` contract anchoring payout-run manifests (hash + recipient count, no amounts). Why not picked: a direct competitor (`Vire`) appeared on Dec 14–15 combining confidential treasury + muxed invoicing + passkeys, and `payslip` already did confidential payroll with the same stack at HackMeridian. Still the best fallback if we want maximum “new primitive” story; proof generation and deployment are the main risks.
- **Alt 2 — Yield router.** Pitch: “One USDC balance that moves between DeFindex vaults and Blend pools based on live APY, with risk labels and a capped rebalance policy.” Why not picked: depends on a DeFindex API key (Console signup/email) or direct vault calls plus Blend v2.1 pool integration, and testnet APYs can be undefined — too many external unknowns for a 2–4 day window. `zitian` already built a Blend/DeFindex aggregator in October.

**Switching rule:** do not switch mid-build because a checkpoint slips (use the fallbacks in §7). Switch only if, at the end of P1, the contract still cannot hold/transfer testnet USDC at all or the credit loop cannot be demonstrated; in that case Alt 1 is the fallback (its stack is independent of the credit contract).

---

## 4. Closest competitor builds (the table a judge will compare us to)

| Build / project | What it actually does | Why Restock is different | Link |
|---|---|---|---|
| **LCRD Stellar** (#54842, listed) | On-chain credit scoring for Stellar wallets; API/scores | Scores wallets; no capital, no merchant underwriting, no repayment rail. Restock turns sales history into an advance and collects at the till | [repo](https://github.com/Lucred/lucred-wallet-connect) · [site](https://stellar.lcrd.fi) |
| **OrbitAjo** (#54979, listed) | Borrow against your upcoming rotating-savings (ajo) payout | Consumer ROSCA credit, collateralised by a future pot; Restock is merchant revenue-based credit repaid per sale | [repo](https://github.com/Scovic-cyber/orbitajo) · [demo](https://scovic-cyber.github.io/orbitajo/) |
| **CrossCheck** (#54824, listed) | Multi-oracle price source that only answers when oracles agree; works with Blend v2 | Oracle infrastructure, not credit. Restock needs no oracle because advances and repayments are USDC-denominated | [repo](https://github.com/0xaje/CrossCheck) |
| **MuxFlow** (#54721, listed) | Muxed invoice settlement with Blend v2.1 auto-yield | Treasury/invoice yield product; no underwriting or merchant credit | [repo](https://github.com/Candra0x6/muxflow) |
| **Constella** (#54864, listed) | Goal-based savings with digital dollars and tokenized US Treasuries | Deposit/savings product for consumers; Restock is a credit product for businesses | [Constella](https://github.com/Ary0520/Constella) |
| **Sash** (GitHub, unlisted Dec 14–15) | Merchant working-capital desk: 5 sale receipts unlock a ladder; advance repaid by a fixed cut of next sales; demo `SASH` token; single lender; NGN quote via Reflector | Closest idea, but: demo asset instead of USDC; receipt-count ladder instead of a transparent Horizon score; single lender instead of an LP pool with shares/utilization cap; its README does not document an underwriting refusal path | [repo](https://github.com/emarc99/sash) |
| **DomesticPay** (GitHub, unlisted Dec 15) | Pay domestic workers in USDC with advance repayment, emergency fund, credit passport | Wage advance for workers; Restock underwrites business sales and collects at checkout | [repo](https://github.com/Maurezg7/domesticpay) |
| **Tidemarks / FactorChain** (prior hackathons, 2026) | Invoice factoring / receivables marketplaces | Invoice-based, not daily-sales-based; Restock’s repayment is automatic per sale rather than at invoice maturity | [Tidemarks](https://github.com/tidemarks-code/tidemarks-contracts) |
| **Mystic / Ascend** (funded ecosystem projects) | Institutional RWA-backed lending / repo (tokenized treasuries, gold) | Different collateral (regulated securities), institutional users; Restock is for small merchants with payment history | [Ascend](https://ascend.gl) · [Mystic](https://mysticfinance.xyz) |
| **Agent policy vaults** (112 in the 320, e.g. 15 OrbitGuards) | Cap/list/guard an AI agent’s spending | Different problem and user; Restock is a lender, not a wallet guardrail | [Example: SpendGuard](https://github.com/zynthlabsio/spendguard) |

---

## 5. Winner: Restock

### 5.1 Problem and who uses it

Stellar merchants — market stalls, cafés, online sellers and small distributors in emerging markets — increasingly accept USDC and settle in seconds on Stellar. But when they need cash for stock, a slow month or an emergency repair, they face the same wall as every other small business: banks want collateral and months of paperwork, and local lenders are slow and expensive. At the same time, their **sales history is already on a public ledger** — a verifiable revenue stream that no one has been able to lend against at the point of sale.

**Users:**

1. **Merchant (borrower).** Wants a 30–60 day advance for inventory; values that repayment happens as a small fixed percentage of each sale, not a monthly bill that can default. Example: a shop taking 500 USDC/month gets a 150 USDC advance; 10% of each sale repays it automatically; once paid, the split stops.
2. **Lender (LP).** Holds USDC and wants short-duration, high-turnover yield backed by real payments rather than a volatile token. Deposits into the pool, receives shares; interest comes from the merchant’s factor fee (e.g., 5–12% per cycle).
3. **Distribution partner.** Stellar wallets, anchors and the ecosystem’s merchant-payment products (84 projects tagged “Merchant Payments” and 305 tagged “Payments” in the Lumen Loop database) can offer Restock as a merchant financing feature without building a lender.

**Why Stellar:** instant, cents-level settlement makes per-sale repayment economically viable (card rails cannot split a $3 sale in real time); USDC is already the unit of account; Soroban can hold the pool, enforce the split and let the merchant and lenders audit the same state. The pitch is not “DeFi yields”; it is “working capital that repays itself as you sell.”

### 5.2 Product flow (See → Act → Confirm → Prove)

1. **Underwrite.** `pnpm underwrite <merchant>` reads the merchant’s last 30/90 days of USDC payments from Horizon and prints a transparent score with reasons: 30-day volume, payment count, unique payers, largest-payer concentration. Too little history or too concentrated → **refused with a reason** (shown in the UI and test suite).
2. **Offer.** The lender/underwriter sets an on-chain offer: limit (≤30% of trailing 30-day sales, capped by pool liquidity), factor (1.05–1.12), repayment split (10–20% of each sale), expiry ledger.
3. **Advance.** Merchant accepts. The pool sends USDC to the merchant; the contract records `owed = amount × factor`. Over-limit requests, expired offers and insufficient pool liquidity revert with distinct errors (all tested).
4. **Sell.** Customers pay through the Restock storefront (`/storefront`) — a single Soroban call that pulls USDC from the customer (one auth) and splits it atomically: `repay = min(owed, sale × split_bps / 10_000)` goes to the pool, the rest goes straight to the merchant. The split stops automatically and permanently once `owed = 0`. A no-active-advance sale passes 100% through.
5. **Prove.** Every step emits events and a tx hash; the public `/proof` page lists contract IDs and hashes; `pnpm verify` re-checks them against testnet; `pnpm underwrite` recomputes the offer from Horizon.

### 5.3 What actually runs on Stellar

| Component | Detail |
|---|---|
| **RestockPool contract** (our code) | Soroban Rust contract, `soroban-sdk 30.0.0`, built to `wasm32v1-none` with Stellar CLI 30.0.1. **Contract ID: TBD in P1** — written to `deployments/testnet.json` and README (`stellar contract deploy` tx hash also recorded). |
| **Asset** | Circle testnet USDC SAC: `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` (asset `USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`, 7 decimals). No custom token, no mock asset. |
| **Networks / APIs** | Soroban testnet RPC `https://soroban-testnet.stellar.org`; Horizon testnet `https://horizon-testnet.stellar.org`; explorer `https://stellar.expert/explorer/testnet`. |
| **Contract entry points** | `__constructor(admin, usdc)`; `deposit(lp, amount) -> shares`; `withdraw(lp, shares) -> amount`; `set_offer(merchant, limit, factor_bps, split_bps, expires_ledger, score)` (admin); `accept_advance(merchant, amount) -> advance_id`; `pay(customer, merchant, amount)`; `repay(merchant, amount)`; views `pool_state`, `advance_state(merchant)`, `offer(merchant)`, `shares_of(lp)`. |
| **Accounting invariants** | `total_assets = usdc_balance_in_contract + outstanding_receivable`; shares mint/burn at NAV; `repay ≤ outstanding`, `repay ≤ sale`; `split_bps ≤ 10_000`; advances ≤ utilizable liquidity (`max_utilization_bps`, default 8,000); no active advance can be accepted twice; `owed` becomes 0 and split stops. |
| **SDKs / stack** | Rust + `soroban-sdk 30.0.0`; TypeScript/Node 22 with `@stellar/stellar-sdk 17.4.0` (or Scaffold Stellar typed clients); Next.js (App Router) on Vercel; Horizon REST for underwriting; no database required (state read from chain). |
| **What runs off-chain** | `scripts/underwrite.ts` (score + offer recommendation from Horizon), `scripts/seed-demo.ts` (funds demo accounts, generates 25–30 USDC sales, runs the loop), `scripts/verify.ts` (re-checks proof table). The score formula is in code and printed with reasons; anyone can re-run it. |
| **Recorded proof (filled in P1–P3)** | Deploy tx; LP `deposit`; `set_offer`; `accept_advance`; a `pay` sale split (e.g., 10 USDC sale → 1 USDC to pool, 9 USDC to merchant); final `repay`/sale to zero; LP `withdraw`. Each will be a `stellar.expert/explorer/testnet/tx/…` link in the README. |

**Underwriting formula (v1, documented as a heuristic, not a credit bureau):** from the last 30 days of USDC payments to the merchant’s Stellar account (excluding self-payments): volume `V30`, payment count `N30`, unique payers `U30`, largest-payer share `C`. Score (0–100) = 30·min(V30/500,1) + 25·min(N30/25,1) + 25·min(U30/8,1) + 20·(1−C). Refuse if `V30 < 80 USDC` or `U30 < 3`. Limit = `min(0.30·V30, 0.15·V90, 0.80·pool_liquidity)`; factor_bps = `10_500 + (100 − score) × 7` (5–12% total fee); split_bps = `1_000 + (100 − score) × 5` (10–20%). The merchant’s seeded testnet history is compressed into one day (Horizon cannot be backdated), so v1 does not score day-to-day consistency; production adds a 90-day consistency term — stated in the README’s limits.

### 5.4 Why it is original vs the field

- **0 of 320** listed builds finance merchants from sales. The only listed builds touching credit are **LCRD Stellar** (a wallet credit score) and **OrbitAjo** (borrowing against a savings-circle payout). The 320 includes 112 agent-policy builds, 66 x402/MPP builds, 76 escrow builds and 93 receipt/verification builds — credit is the empty quadrant.
- **Payment-native, not a wrapper:** the underwriting signal (Horizon payment history), the disbursement (USDC), and the collection mechanism (atomic split on each checkout sale) all live on Stellar. This is the “real twist on a known idea” the rubric asks for: revenue-based financing / merchant cash advance is proven offline (Square Capital, YouLend, Kabbage), but its unit economics depend on real-time split collection and cheap settlement, which Stellar provides and card rails do not.
- **Two-sided product, not a demo script:** the LP pool with shares and a utilization cap makes it a market (merchants + lenders), and the refusal paths make the underwriting believable.
- **Honest differentiation from Sash:** Sash (unlisted) validates merchant credit; Restock is sharper on the things judges can check: real Circle testnet USDC instead of a demo token, a transparent score recomputed from Horizon with rejection reasons, and pooled lender liquidity instead of a single funder. If Sash is submitted, we win on Working product and Market fit, not by pretending it doesn’t exist — we cite it in Related Work.

### 5.5 Rubric mapping (what to write in the README)

| Criterion | How Restock earns it |
|---|---|
| **Working product /30** | Contract deployed on testnet; full loop run with real testnet USDC; live Vercel demo with one-click personas (merchant, customer, lender, underwriter); a tx hash for every step; `pnpm verify` re-checks all of them; one-command seed script reproduces the loop. |
| **Innovation /25** | First merchant working-capital protocol on Stellar: underwrite from public Horizon sales history, advance USDC from an LP pool, auto-repay at the point of sale with a hard stop at zero. No oracle needed; no mock balances. |
| **Market fit /25** | Clear two-sided users (merchants + USDC lenders); 84 merchant-payment and 305 payment projects in the Stellar ecosystem DB that can distribute it; emerging-market SME working capital is a proven, large need; Stellar’s low fees make small-ticket splits viable. |
| **Code quality /20** | Single-purpose contract with documented invariants and custom errors; unit tests for every path (including refusals), proptest invariants, end-to-end script; CI (fmt, clippy, tests, wasm build, TS lint); typed TS client; README + `JUDGE.md` + limits; upstream attribution (Horizon docs, Stellar SDK). |

---

## 6. Build plan — 3 phases with testable checkpoints

Assumes one engineer + AI agents, ~2–4 focused days. **Do not start P2 until the P1 checkpoint passes on-chain.**

### P1 — Minimal contract on testnet + tx hash (Day 1, ~6–8 h)

**Tasks**
- Scaffold repo: Rust workspace `contracts/restock-pool` (`soroban-sdk 30.0.0`, `crate-type = ["cdylib"]`, wasm target `wasm32v1-none`), `scripts/` (TS, Node 22), `deployments/`, `proof/`, `.env.example`, `Makefile` or pnpm scripts, CI workflow.
- Implement `RestockPool`: constructor, LP deposit/withdraw with shares, `set_offer`/`accept_advance`, `pay` with atomic split, `repay`, views, admin util cap, custom errors (`OfferExpired`, `OverLimit`, `InsufficientLiquidity`, `NoActiveAdvance`, `AdvanceActive`, `InvalidAmount`, `Unauthorized`, `SplitTooHigh`).
- Unit tests in Rust: share math, first deposit, rounding, util cap, full lifecycle, split bounded by owed, split stops at zero, no-advance sale passes 100%, refusal paths, double-accept blocked, withdraw limited by liquidity, auth checks.
- Install Stellar CLI 30.0.1 (or newer 30.x); `rustup target add wasm32v1-none`; `stellar keys generate dev --network testnet --fund`; build with `stellar contract build`; deploy contract with constructor args (admin, USDC SAC); write `deployments/testnet.json` (contract ID, wasm hash, deploy tx).
- Acquire testnet USDC for the LP (Circle faucet https://faucet.circle.com → Stellar Testnet; if captcha blocks: path payment XLM→USDC via testnet DEX — the order book has ~43 USDC and ~1,540 USDC asks as of Dec 17; last resort: contract supports any SEP-41 asset, use a clearly labelled test asset).
- Scripted loop: LP deposit 100 USDC → `set_offer` (limit 60, factor 10%, split 10%) → `accept_advance` 50 USDC → customer `pay` 10 USDC (expect 1 to pool, 9 to merchant) → repay to zero → LP withdraw.

**Checkpoint (hard gate)**
- [ ] Contract ID exists on testnet and is linked in `deployments/testnet.json`.
- [ ] Explorer links (tx hashes) recorded for: deploy, LP deposit, set_offer, accept_advance, at least one `pay` split, full repayment to zero, LP withdraw.
- [ ] `cargo test` green (≥12 tests), including one refusal test (over-limit or expired offer).
- [ ] `pnpm verify:p1` prints the tx table from `deployments/testnet.json` and exits 0.
- [ ] If any item fails, debug only (fallbacks in §7); no UI work.

### P2 — End-to-end flow + UI/CLI (Days 2–3, ~10–14 h)

**Tasks**
- `scripts/underwrite.ts`: pull Horizon `/accounts/{merchant}/payments` (last 30/90 days, USDC only, exclude self-payments), compute score/limit/factor/split, print reasons and JSON. Store sample output in `proof/underwriting.json`.
- `scripts/seed-demo.ts`: create merchant, 8–10 customer accounts, 2–3 LP accounts (Friendbot for XLM; trustlines + USDC via path payment/faucet); seed 25–30 real USDC sales to the merchant (small amounts) so underwriting has real on-chain history; run underwrite → set_offer → accept_advance → 3–4 storefront sales → record hashes. Idempotent + retry on `txBadSeq`/RPC errors.
- Next.js app (App Router) with no-signup judge mode (demo keys server-side, clearly labelled “testnet demo keys — never use on mainnet”):
  - `/` landing: pitch, “open judge demo”, live contract/tx proof bar.
  - `/judge`: 60-second path — 4 buttons: “Run underwriting”, “Accept advance”, “Customer buys 10 USDC”, “Repay / withdraw”, each showing the resulting tx hash; plus one button that forces a **refusal** (over-limit request).
  - `/merchant`: advance balance, owed/remaining, % repaid, sales list, “simulate sale”.
  - `/storefront`: customer checkout; shows the split (e.g., “10.00 USDC → 1.00 lender · 9.00 merchant”) with explorer link.
  - `/lender`: pool TVL, shares, share price, utilization, estimated yield, deposit/withdraw.
  - `/proof`: table of all contract IDs and tx hashes (from `deployments/testnet.json`), with `pnpm verify` output.
- Deploy to Vercel; env vars: RPC URL, Horizon URL, USDC SAC, RestockPool ID, demo signer keys (testnet only, in Vercel env — not committed).
- Keep a `pnpm demo` CLI path that runs the loop headlessly and prints hashes (CLI/UI both exist).

**Checkpoint**
- [ ] Public Vercel URL opens with no sign-up; `/judge` runs the full loop in under 90 seconds.
- [ ] Storefront sale produces a visible split tx; merchant page’s outstanding decreases; after final payment, `owed = 0` and a further sale passes 100% to merchant.
- [ ] LP can deposit and withdraw; utilization cap enforced (a 5th test tries to over-borrow and is rejected).
- [ ] Underwriting output matches the on-chain offer parameters; a low-history merchant is refused and the reason is shown.
- [ ] `pnpm verify` checks every hash/contract in the proof table; output saved to `proof/verify.txt`.

### P3 — Tests, docs, demo script, README proof (Day 4, ~5–7 h)

**Tasks**
- Contract: add proptest invariants (`sum shares`, `total_assets ≥ 0`, `owed ≥ 0`, `repay ≤ sale`, `owed_after ≤ owed_before`, utilization cap, `split_bps ≤ 10_000`), edge cases, event assertions; run `cargo fmt --check`, `cargo clippy -- -D warnings`.
- TS tests: underwriting score/refusal unit tests with fixtures; seed script dry-run test; `verify` script test; optional local Soroban E2E (if time) or testnet E2E in CI (manual/nightly).
- CI: GitHub Actions for Rust (fmt, clippy, test, wasm build) and web (typecheck, lint, build). Badge in README.
- `scripts/demo.sh` (or `pnpm demo`): one command repeats the whole proof loop and rewrites `proof/*.json`; `pnpm verify` checks it.
- README: what/who/how to run; **“Everything is real” table** (feature → status → proof link); quick judge path; contract IDs + tx hashes; rubric section; limits (`What this is not`); related work (Sash, LCRD, OrbitAjo); AI/agents disclosure; first commit date; license (MIT).
- `JUDGE.md` and `llms-full.txt` for AI-assisted judges; `/judge` page.
- Optional 90-second screen-recorded demo (no video required; only if time remains) — real recording, explorer visible, show one refusal and one split.

**Checkpoint**
- [ ] CI green on `main`; fresh clone follows README commands and produces `proof/p1.json`/`proof/e2e.json`.
- [ ] README “Everything is real” table has no “simulated” rows except labelled demo keys/testnet USDC; all links resolve.
- [ ] `pnpm verify` result committed and matches live testnet.
- [ ] Repo made **public**, DoraHacks BUIDL submitted with repo link + contract IDs + tx hashes + live link (before 2026-12-29 20:00 UTC).

---

## 7. Risks and fallbacks

| Risk | Likelihood | Impact | Mitigation / fallback |
|---|---|---|---|
| Circle testnet faucet is captcha-gated; no USDC for demo | Medium | High | Script acquires USDC via testnet DEX path payment (`stellar tx new change-trust` + `path-payment-strict-receive`, XLM→USDC; order book checked Dec 17: 43.7 and 1,542.5 USDC asks). If still blocked, deploy a clearly labelled test SEP-41 asset (`USDX`) and keep the constructor asset-agnostic; never call it USDC. The contract accepts any SEP-41 token. |
| Stellar CLI not installed / version mismatch; Rust target is `wasm32-wasip2` not `wasm32v1-none` | Medium | High | Install Stellar CLI 30.0.1 release binary (`cargo install` or GitHub release); `rustup target add wasm32v1-none`; pin `soroban-sdk = "=30.0.0"`; build with `stellar contract build`; avoid nightly/other targets. Verify wasm deploys with a tiny hello contract before writing the full contract if needed. |
| Testnet RPC/Horizon flakiness, `txBadSeq`, 429s | Medium | Medium | Retry with backoff; poll tx status before next tx; one signing account per role; seed script idempotent with a state file; use a second RPC provider if available. |
| Stellar testnet reset during build | Low (docs list a Dec 16 reset but chain is live at ledger ~6.30M and Dec 14–16 contracts exist) | High | `deployments/testnet.json` is disposable: one-command redeploy + reseed (`pnpm deploy:testnet && pnpm seed:demo`), README proof table regenerated; keep demo keys out of git. |
| Can’t backdate 30 days of testnet history for underwriting | High | Low | Score uses volume, payment count, payer count and concentration (not day-spread) in v1; seeded history is real on-chain data compressed into one day; disclosed in limits; production formula adds 90-day consistency. |
| Merchant can divert sales off the contract | High in production | High | MVP advances only ≤30% of trailing 30-day sales for ≤60 days; integrated Restock checkout is the collection rail; disclose as the #1 limitation; roadmap: smart-account collection account + revenue covenant / attestation. Judges reward naming this before they find it. |
| LP withdrawal illiquidity | Medium | Medium | `max_utilization_bps = 8000`; withdrawals only from liquid balance; tests cover the refusal; UI shows liquid vs outstanding. |
| Scope creep (passkey login, multi-currency, XLM sales, collections, video) | Medium | Medium | Freeze scope at the core loop; passkey login and Reflector FX normalization are explicitly out of scope (stretch only after P3). |
| Unlisted competitor (Sash) ships a similar story | Medium | Medium | Differentiate on real USDC, transparent Horizon underwriting + refusal, pooled LP shares and polish; cite it in Related Work. We do not need to be first, just clearly the most complete and verifiable. |

---

## 8. How to run (intended runbook for the finished repo)

Until P1 lands, the repo contains only this document and the README skeleton. The runbook below is the acceptance target for P1–P3 — commands will be finalised as the scripts land.

```bash
# prerequisites
rustc --version          # 1.100.x (installed)
rustup target add wasm32v1-none
stellar --version        # 30.0.1
node --version           # >= 22
pnpm --version           # 10.x

git clone https://github.com/gopanihitansh5-collab/stellar-orbit.git
cd stellar-orbit
pnpm install
cp .env.example .env     # testnet RPC/Horizon + USDC SAC pre-filled; demo keys are generated locally

# 1. build + test the contract
cargo test --workspace
stellar contract build

# 2. deploy to testnet (writes deployments/testnet.json)
stellar keys generate dev --network testnet --fund
pnpm deploy:testnet

# 3. reproduce the full demo loop (LP deposit → advance → split sale → repay → withdraw)
pnpm seed:demo
pnpm verify

# 4. run the UI locally
pnpm dev                 # http://localhost:3000  → /judge for the 60-second path

# 5. headless proof
pnpm underwrite <merchant-address>   # recompute score/limit from Horizon
pnpm demo                            # full loop, prints tx hashes
```

**Repo layout (planned):** `contracts/restock-pool/` (Rust) · `scripts/` (TS: deploy, seed, underwrite, verify, demo) · `web/` (Next.js) · `deployments/testnet.json` · `proof/` (verify + underwriting output) · `README.md` · `JUDGE.md` · `llms-full.txt` · `.github/workflows/ci.yml`.

**Judge’s 60-second path:** open the live URL → `/judge` → click “Run underwriting” → “Accept advance” → “Customer buys 10 USDC” (watch split) → “Force over-limit” (see refusal) → `/proof` for every tx hash.

---

## 9. Honest limits (write these into the README before judges find them)

- **Testnet only**, Circle testnet USDC; demo signer keys are held server-side on the demo deployment for one-click judging (never acceptable on mainnet).
- **Underwriting is a transparent heuristic**, not a credit model: it uses only public Horizon USDC payment history, assumes the merchant’s sales run through the Restock checkout once an advance is active, and does not measure refunds, chargebacks or off-chain sales.
- **Revenue diversion is possible** if a merchant routes sales around the checkout; the MVP does not have legal covenants or on-chain escrow of future receivables. Advances are capped at 30% of trailing sales and short-dated to limit exposure.
- **No fiat, no KYC, no legal agreement**; this is a hackathon prototype, not a licensed lending product.
- **No oracle, no XLM/EURC normalization in v1** — USDC in, USDC out; multi-asset sales would use Reflector/RedStone in production.
- **No passkey login in v1** (stretch only); the contract is the trust boundary and the demo uses generated testnet keys.

---

## 10. Links and references

**Hackathon / scan**
- Hackathon: https://dorahacks.io/hackathon/stellar-hacks-full-orbit (detail / builds / ideas / resources / rules)
- Build-list mirror used for the scan: https://stellarlight.xyz/hackathons/stellar-hacks-full-orbit (320 builds)
- Local scan data: `/home/ubuntu/hermes-work/stellar-orbit/scout/builds.json`, `builds_compact.txt`, `unlisted_github.json`, `recent_github.json`
- Ecosystem DB (prior art / market counts): https://github.com/lumenloop/stellar-ecosystem-db (981 projects; 305 Payments, 84 Merchant Payments, 65 Lending, 75 Yield, 94 RWA, 28 Privacy)
- Developer resources: https://developers.stellar.org/docs (Soroban SDK 30.0.0, CLI 30.0.1, JS SDK 17.4.0, Scaffold Stellar, Horizon API)

**Stellar surfaces Restock uses**
- Testnet USDC SAC: `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` · asset `USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` (7 decimals)
- Testnet RPC `https://soroban-testnet.stellar.org` · Horizon `https://horizon-testnet.stellar.org` · Explorer `https://stellar.expert/explorer/testnet`
- Stellar Lab (fund accounts / inspect): https://lab.stellar.org
- Circle testnet faucet (USDC): https://faucet.circle.com (select Stellar Testnet)
- CLI agent/x402 guide (path-payment fallback commands): https://developers.stellar.org/docs/tools/cli/agent-cli/guides/pay-for-apis-x402

**Closest builds / prior art**
- LCRD Stellar: https://github.com/Lucred/lucred-wallet-connect · https://stellar.lcrd.fi
- OrbitAjo: https://github.com/Scovic-cyber/orbitajo
- CrossCheck: https://github.com/0xaje/CrossCheck
- MuxFlow: https://github.com/Candra0x6/muxflow
- Sash (unlisted): https://github.com/emarc99/sash
- DomesticPay (unlisted): https://github.com/Maurezg7/domesticpay
- Vire (unlisted, confidential treasury): https://github.com/eugenennamdi/Vire
- payslip (HackMeridian 2026, confidential payroll): https://github.com/34m0r/payslip
- lattice-will (unlisted, PQ inheritance): https://github.com/Afar88/lattice-will
- navline (unlisted, RWA lending): https://github.com/galaxygaming9999-hub/navline
- FleetSafe (listed, CAP-85): https://github.com/Terrakin99/fleetsafe · https://fleetsafe-1kv.pages.dev
- Sunnyfi (prediction): https://github.com/0xpochita/sunnyfi · OrbitSpread (options): https://github.com/syk808/orbitspread
- OZ Confidential Tokens docs: https://docs.openzeppelin.com/stellar-contracts/tokens/confidential/confidential · SDK: https://github.com/brozorec/stellar-confidential-token-sdk
- DeFindex docs (yield-router alternate): https://docs.defindex.io/integration-guide/sandbox · direct calls: https://docs.defindex.io/advanced-documentation/direct-contract-calls/vault-methods · zitian prior: https://github.com/paul-motron/zitian

---

*Prepared 2026-12-17. Selection is locked; P1 starts next. No contracts have been written or deployed yet — contract IDs and tx hashes in this document are explicitly marked TBD and will be filled from `deployments/testnet.json` after P1.*
