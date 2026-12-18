//! Property-based invariant tests for `RestockPool`.
//!
//! Each proptest case drives a fresh pool through random action sequences
//! (set_offer / deposit / withdraw / accept_advance / pay / repay) and asserts
//! the accounting invariants after every action. Cases are capped at 24 so the
//! suite stays fast on a small CI runner (`CARGO_BUILD_JOBS=1`).

use proptest::prelude::*;
use restock_pool::{RestockPool, RestockPoolClient};
use soroban_sdk::{
    testutils::Address as _,
    token::{StellarAssetClient, TokenClient},
    Address, Env,
};

const ONE_USDC: i128 = 10_000_000; // Circle testnet USDC has 7 decimals
const ACTOR_MINT: i128 = 100_000 * ONE_USDC;

struct Harness {
    env: Env,
    pool_id: Address,
    token_id: Address,
    admin: Address,
    lps: [Address; 2],
    merchant: Address,
    customer: Address,
    total_supply: i128,
}

impl Harness {
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let lp1 = Address::generate(&env);
        let lp2 = Address::generate(&env);
        let merchant = Address::generate(&env);
        let customer = Address::generate(&env);

        let sac = env.register_stellar_asset_contract_v2(admin.clone());
        let token_id = sac.address();
        let pool_id = env.register(RestockPool, (&admin, &token_id));

        let asset = StellarAssetClient::new(&env, &token_id);
        asset.mint(&lp1, &ACTOR_MINT);
        asset.mint(&lp2, &ACTOR_MINT);
        asset.mint(&merchant, &ACTOR_MINT);
        asset.mint(&customer, &ACTOR_MINT);

        Self {
            env,
            pool_id,
            token_id,
            admin,
            lps: [lp1, lp2],
            merchant,
            customer,
            total_supply: 4 * ACTOR_MINT,
        }
    }

    fn pool(&self) -> RestockPoolClient<'_> {
        RestockPoolClient::new(&self.env, &self.pool_id)
    }

    fn token(&self) -> TokenClient<'_> {
        TokenClient::new(&self.env, &self.token_id)
    }

    fn balance(&self, who: &Address) -> i128 {
        self.token().balance(who)
    }

    /// Core accounting invariants that must hold after every action.
    fn check_invariants(&self, ctx: &str) {
        let pool = self.pool();
        let st = pool.pool_state();
        let cash = self.balance(&self.pool_id);
        let receivable = pool.total_receivable();

        assert_eq!(
            st.available_liquidity, cash,
            "{ctx}: available_liquidity != pool token balance"
        );
        assert_eq!(
            st.total_receivable, receivable,
            "{ctx}: total_receivable view mismatch"
        );
        assert_eq!(
            st.total_assets,
            cash + receivable,
            "{ctx}: total_assets != cash + receivable"
        );
        assert!(st.total_assets >= 0, "{ctx}: negative total_assets");
        assert!(st.total_shares >= 0, "{ctx}: negative total_shares");
        assert!(st.total_receivable >= 0, "{ctx}: negative receivable");
        assert!(cash >= 0, "{ctx}: negative pool cash");

        let expected_util = if st.total_assets > 0 {
            (st.total_receivable * 10_000 / st.total_assets) as u32
        } else {
            0
        };
        assert_eq!(
            st.utilization_bps, expected_util,
            "{ctx}: utilization formula mismatch"
        );
        assert!(st.utilization_bps <= 10_000, "{ctx}: utilization above 100%");
        assert_eq!(
            st.max_utilization_bps,
            pool.max_utilization_bps(),
            "{ctx}: cap view mismatch"
        );

        let s0 = pool.shares_of(&self.lps[0]);
        let s1 = pool.shares_of(&self.lps[1]);
        assert!(s0 >= 0 && s1 >= 0, "{ctx}: negative LP shares");
        assert_eq!(s0 + s1, st.total_shares, "{ctx}: LP shares != total_shares");

        let owed = pool
            .advance_state(&self.merchant)
            .map(|a| a.owed)
            .unwrap_or(0);
        assert!(owed >= 0, "{ctx}: negative owed");
        assert_eq!(receivable, owed, "{ctx}: receivable != active advance owed");

        // LP + merchant + customer + pool hold exactly the minted USDC.
        let supply = self.balance(&self.lps[0])
            + self.balance(&self.lps[1])
            + self.balance(&self.merchant)
            + self.balance(&self.customer)
            + cash;
        assert_eq!(supply, self.total_supply, "{ctx}: USDC not conserved");
    }

    fn apply(&self, action: &Action, step: usize) {
        let pool = self.pool();
        match action {
            Action::SetOffer {
                limit,
                factor_bps,
                split_bps,
                score,
            } => {
                let expires = 1_000_000u32;
                let res = pool.try_set_offer(
                    &self.admin,
                    &self.merchant,
                    limit,
                    factor_bps,
                    split_bps,
                    &expires,
                    score,
                );
                assert!(
                    res.is_ok(),
                    "step {step}: valid set_offer rejected: {res:?}"
                );
                let stored = pool.offer(&self.merchant).expect("offer must be stored");
                assert_eq!(stored.limit, *limit);
                assert_eq!(stored.factor_bps, *factor_bps);
                assert_eq!(stored.split_bps, *split_bps);
                assert_eq!(stored.expires_ledger, expires);
                assert_eq!(stored.score, *score);
            }

            Action::Deposit { lp, amount } => {
                let lp_addr = &self.lps[usize::from(*lp)];
                let st = pool.pool_state();
                let before_bal = self.balance(lp_addr);
                let expected = if st.total_shares == 0 {
                    *amount
                } else if st.total_assets > 0 {
                    (*amount)
                        .checked_mul(st.total_shares)
                        .expect("no overflow")
                        / st.total_assets
                } else {
                    0
                };

                let res = pool.try_deposit(lp_addr, amount);
                match res {
                    Ok(Ok(shares)) => {
                        assert!(expected > 0, "step {step}: zero shares minted");
                        assert_eq!(
                            shares, expected,
                            "step {step}: deposit shares != NAV formula"
                        );
                        assert_eq!(
                            self.balance(lp_addr),
                            before_bal - amount,
                            "step {step}: LP balance after deposit"
                        );
                    }
                    _ => {
                        assert_eq!(
                            expected, 0,
                            "step {step}: valid deposit failed (amount {amount})"
                        );
                        assert_eq!(
                            self.balance(lp_addr),
                            before_bal,
                            "step {step}: failed deposit moved funds"
                        );
                    }
                }
            }

            Action::Withdraw { lp, shares } => {
                let lp_addr = &self.lps[usize::from(*lp)];
                let st = pool.pool_state();
                let lp_shares = pool.shares_of(lp_addr);
                let cash = self.balance(&self.pool_id);
                let before_bal = self.balance(lp_addr);
                let nav = if st.total_shares > 0 && *shares > 0 && *shares <= lp_shares {
                    (*shares)
                        .checked_mul(st.total_assets)
                        .expect("no overflow")
                        / st.total_shares
                } else {
                    0
                };

                let res = pool.try_withdraw(lp_addr, shares);
                match res {
                    Ok(Ok(amount)) => {
                        assert!(
                            *shares > 0 && *shares <= lp_shares,
                            "step {step}: withdraw beyond LP shares succeeded"
                        );
                        assert!(nav > 0, "step {step}: zero-NAV withdraw succeeded");
                        assert_eq!(amount, nav, "step {step}: withdraw amount != NAV");
                        assert!(
                            amount <= cash,
                            "step {step}: withdraw exceeded pool cash"
                        );
                        assert_eq!(
                            self.balance(lp_addr),
                            before_bal + amount,
                            "step {step}: LP did not receive withdrawn USDC"
                        );
                    }
                    _ => {
                        let should_fail = *shares <= 0
                            || *shares > lp_shares
                            || st.total_shares <= 0
                            || nav <= 0
                            || nav > cash;
                        assert!(
                            should_fail,
                            "step {step}: valid withdraw failed (shares {shares}, nav {nav}, cash {cash})"
                        );
                        assert_eq!(
                            self.balance(lp_addr),
                            before_bal,
                            "step {step}: failed withdraw moved funds"
                        );
                    }
                }
            }

            Action::Accept { amount } => {
                let st = pool.pool_state();
                let cash = st.available_liquidity;
                let offer = pool.offer(&self.merchant);
                let active = pool.has_active_advance(&self.merchant);
                let ledger = self.env.ledger().sequence();
                let merchant_before = self.balance(&self.merchant);
                let adv_before = pool.advance_state(&self.merchant);

                let mut expected_owed = 0i128;
                let mut should_accept = false;
                if let Some(o) = &offer {
                    if ledger <= o.expires_ledger && *amount <= o.limit && !active {
                        expected_owed = (*amount)
                            .checked_mul(o.factor_bps as i128)
                            .expect("no overflow")
                            / 10_000;
                        let new_receivable = st.total_receivable + expected_owed;
                        let new_assets = st.total_assets + (expected_owed - *amount);
                        let cash_ok = *amount <= cash;
                        let cap_ok = new_receivable * 10_000
                            <= new_assets * st.max_utilization_bps as i128;
                        should_accept = cash_ok && cap_ok;
                    }
                }

                let res = pool.try_accept_advance(&self.merchant, amount);
                match res {
                    Ok(Ok(_id)) => {
                        assert!(
                            should_accept,
                            "step {step}: accept succeeded when it should not (active={active}, offer={offer:?}, cash={cash}, amount={amount})"
                        );
                        let adv = pool
                            .advance_state(&self.merchant)
                            .expect("advance must be stored");
                        assert_eq!(adv.principal, *amount);
                        assert_eq!(adv.owed, expected_owed);
                        let st_after = pool.pool_state();
                        assert!(
                            st_after.utilization_bps <= st_after.max_utilization_bps,
                            "step {step}: advance pushed utilization {} over cap {}",
                            st_after.utilization_bps,
                            st_after.max_utilization_bps
                        );
                        assert_eq!(
                            self.balance(&self.merchant),
                            merchant_before + amount,
                            "step {step}: merchant did not receive principal"
                        );
                        assert_eq!(
                            pool.offer(&self.merchant),
                            None,
                            "step {step}: offer not consumed"
                        );
                    }
                    _ => {
                        assert!(
                            !should_accept,
                            "step {step}: valid accept failed (offer={offer:?}, cash={cash}, amount={amount})"
                        );
                        assert_eq!(
                            self.balance(&self.merchant),
                            merchant_before,
                            "step {step}: failed accept moved funds"
                        );
                        assert_eq!(
                            pool.advance_state(&self.merchant),
                            adv_before,
                            "step {step}: failed accept changed advance"
                        );
                    }
                }
            }

            Action::Pay { amount } => {
                let adv_before = pool.advance_state(&self.merchant);
                let (owed_before, split_bps) = match &adv_before {
                    Some(a) if a.owed > 0 => (a.owed, a.split_bps),
                    _ => (0i128, 0u32),
                };
                let expected_repaid = if owed_before > 0 {
                    let split = (*amount)
                        .checked_mul(split_bps as i128)
                        .expect("no overflow")
                        / 10_000;
                    split.min(owed_before)
                } else {
                    0
                };
                let expected_owed_after = owed_before - expected_repaid;
                let customer_before = self.balance(&self.customer);
                let merchant_before = self.balance(&self.merchant);
                let cash_before = self.balance(&self.pool_id);

                let res = pool.try_pay(&self.customer, &self.merchant, amount);
                let pay = match res {
                    Ok(Ok(p)) => p,
                    other => panic!("step {step}: pay failed unexpectedly: {other:?}"),
                };

                assert_eq!(
                    pay.repaid, expected_repaid,
                    "step {step}: split repayment mismatch"
                );
                assert_eq!(pay.merchant_amount, *amount - expected_repaid);
                assert_eq!(pay.owed_after, expected_owed_after);
                assert!(
                    pay.repaid <= *amount,
                    "step {step}: split exceeded sale amount"
                );
                assert!(pay.merchant_amount >= 0, "step {step}: negative merchant cut");
                assert_eq!(pay.repaid + pay.merchant_amount, *amount);
                assert!(pay.owed_after >= 0, "step {step}: owed went negative");
                if owed_before == 0 {
                    assert_eq!(pay.repaid, 0, "step {step}: no advance must pass 100%");
                }
                assert_eq!(
                    self.balance(&self.customer),
                    customer_before - amount,
                    "step {step}: customer balance"
                );
                assert_eq!(
                    self.balance(&self.merchant),
                    merchant_before + pay.merchant_amount,
                    "step {step}: merchant balance"
                );
                assert_eq!(
                    self.balance(&self.pool_id),
                    cash_before + pay.repaid,
                    "step {step}: pool cash"
                );
                if let Some(a) = pool.advance_state(&self.merchant) {
                    assert_eq!(a.owed, expected_owed_after);
                }
            }

            Action::Repay { amount } => {
                let adv_before = pool.advance_state(&self.merchant);
                let owed_before = adv_before.as_ref().map(|a| a.owed).unwrap_or(0);
                let merchant_before = self.balance(&self.merchant);
                let cash_before = self.balance(&self.pool_id);
                let should_succeed = owed_before > 0 && *amount <= owed_before;

                let res = pool.try_repay(&self.merchant, amount);
                match res {
                    Ok(Ok(owed_after)) => {
                        assert!(
                            should_succeed,
                            "step {step}: repay succeeded without active advance/within owed (owed {owed_before}, amount {amount})"
                        );
                        assert_eq!(owed_after, owed_before - amount);
                        assert!(owed_after >= 0, "step {step}: owed went negative");
                        assert_eq!(
                            self.balance(&self.merchant),
                            merchant_before - amount,
                            "step {step}: merchant balance after repay"
                        );
                        assert_eq!(
                            self.balance(&self.pool_id),
                            cash_before + amount,
                            "step {step}: pool cash after repay"
                        );
                        let adv = pool.advance_state(&self.merchant).expect("advance stays");
                        assert_eq!(adv.owed, owed_after);
                    }
                    _ => {
                        assert!(
                            !should_succeed,
                            "step {step}: valid repay failed (owed {owed_before}, amount {amount})"
                        );
                        assert_eq!(
                            self.balance(&self.merchant),
                            merchant_before,
                            "step {step}: failed repay moved funds"
                        );
                        assert_eq!(
                            pool.advance_state(&self.merchant),
                            adv_before,
                            "step {step}: failed repay changed advance"
                        );
                    }
                }
            }
        }
    }
}

#[derive(Clone, Debug)]
enum Action {
    SetOffer {
        limit: i128,
        factor_bps: u32,
        split_bps: u32,
        score: u32,
    },
    Deposit {
        lp: bool,
        amount: i128,
    },
    Withdraw {
        lp: bool,
        shares: i128,
    },
    Accept {
        amount: i128,
    },
    Pay {
        amount: i128,
    },
    Repay {
        amount: i128,
    },
}

fn usdc_1_to_500() -> impl Strategy<Value = i128> {
    (1i128..=500).prop_map(|n| n * ONE_USDC)
}

fn arb_action() -> impl Strategy<Value = Action> {
    prop_oneof![
        2 => (usdc_1_to_500(), 10_000u32..=12_000, 1u32..=5_000, 0u32..=100).prop_map(
            |(limit, factor_bps, split_bps, score)| Action::SetOffer {
                limit,
                factor_bps,
                split_bps,
                score,
            }
        ),
        5 => (any::<bool>(), usdc_1_to_500())
            .prop_map(|(lp, amount)| Action::Deposit { lp, amount }),
        4 => (any::<bool>(), usdc_1_to_500())
            .prop_map(|(lp, shares)| Action::Withdraw { lp, shares }),
        5 => usdc_1_to_500().prop_map(|amount| Action::Accept { amount }),
        6 => usdc_1_to_500().prop_map(|amount| Action::Pay { amount }),
        4 => usdc_1_to_500().prop_map(|amount| Action::Repay { amount }),
    ]
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(24))]

    /// Random sequences mixing every contract action must preserve all
    /// accounting invariants after each step, and every success/failure must
    /// match the contract's documented preconditions.
    #[test]
    fn random_action_sequences_preserve_invariants(
        actions in prop::collection::vec(arb_action(), 1..=24)
    ) {
        let h = Harness::new();
        h.check_invariants("initial");
        for (i, action) in actions.iter().enumerate() {
            h.apply(action, i);
            h.check_invariants(&format!("after step {i} ({action:?})"));
        }
    }

    /// No accepted advance may push utilization above max_utilization_bps, and
    /// a draw that would breach the cap, exceed the offer limit, or exceed pool
    /// cash must be rejected with state unchanged.
    #[test]
    fn advance_respects_utilization_cap_and_limits(
        dep_a in 1i128..=1_000,
        dep_b in 1i128..=1_000,
        limit in 1i128..=1_000,
        factor_bps in 10_000u32..=20_000,
        split_bps in 1u32..=5_000,
        draw in 1i128..=1_000,
    ) {
        let h = Harness::new();
        let pool = h.pool();
        pool.deposit(&h.lps[0], &(dep_a * ONE_USDC));
        pool.deposit(&h.lps[1], &(dep_b * ONE_USDC));
        pool.set_offer(
            &h.admin,
            &h.merchant,
            &(limit * ONE_USDC),
            &factor_bps,
            &split_bps,
            &1_000_000,
            &80,
        );

        let st = pool.pool_state();
        let amount = draw * ONE_USDC;
        let owed = amount * factor_bps as i128 / 10_000;
        let new_receivable = st.total_receivable + owed;
        let new_assets = st.total_assets + (owed - amount);
        let should_allow = amount <= limit * ONE_USDC
            && amount <= st.available_liquidity
            && new_receivable * 10_000 <= new_assets * st.max_utilization_bps as i128;

        let res = pool.try_accept_advance(&h.merchant, &amount);
        if should_allow {
            assert!(res.is_ok(), "draw within limit/cash/cap was rejected");
            let st_after = pool.pool_state();
            assert!(st_after.utilization_bps <= st_after.max_utilization_bps);
            assert_eq!(st_after.total_receivable, owed);
            assert_eq!(st_after.available_liquidity, st.available_liquidity - amount);
            assert_eq!(pool.advance_state(&h.merchant).unwrap().owed, owed);
        } else {
            assert!(res.is_err(), "draw beyond limit/cash/cap was accepted");
            assert_eq!(pool.pool_state(), st, "rejected draw changed pool state");
            assert_eq!(pool.advance_state(&h.merchant), None);
        }
        h.check_invariants("utilization cap test");
    }

    /// Withdrawals pay at most the LP's pro-rata NAV value and never more than
    /// pool cash; over-NAV requests fail with state unchanged.
    #[test]
    fn withdraw_bounded_by_nav_and_liquidity(
        dep_a in 1i128..=1_000,
        dep_b in 1i128..=1_000,
        draw in 1i128..=500,
        factor_bps in 10_000u32..=15_000,
        split_bps in 1u32..=5_000,
        sale in 1i128..=500,
        withdraw_frac_bps in 0u32..=10_000u32,
    ) {
        let h = Harness::new();
        let pool = h.pool();
        pool.deposit(&h.lps[0], &(dep_a * ONE_USDC));
        pool.deposit(&h.lps[1], &(dep_b * ONE_USDC));
        pool.set_offer(
            &h.admin,
            &h.merchant,
            &(500 * ONE_USDC),
            &factor_bps,
            &split_bps,
            &1_000_000,
            &80,
        );
        let _ = pool.try_accept_advance(&h.merchant, &(draw * ONE_USDC));
        let _ = pool.pay(&h.customer, &h.merchant, &(sale * ONE_USDC));

        let lp0_shares = pool.shares_of(&h.lps[0]);
        let req = if lp0_shares > 0 {
            lp0_shares * withdraw_frac_bps as i128 / 10_000
        } else {
            0
        };
        let st = pool.pool_state();
        let cash = h.balance(&h.pool_id);
        let nav = if st.total_shares > 0 && req > 0 {
            req * st.total_assets / st.total_shares
        } else {
            0
        };
        let bal_before = h.balance(&h.lps[0]);
        let should_succeed = req > 0 && req <= lp0_shares && nav > 0 && nav <= cash;

        let res = pool.try_withdraw(&h.lps[0], &req);
        if should_succeed {
            let amount = match res {
                Ok(Ok(v)) => v,
                other => panic!("withdraw expected to succeed: {other:?}"),
            };
            assert_eq!(amount, nav, "withdraw amount != pro-rata NAV");
            assert!(amount <= nav && amount <= cash);
            assert_eq!(h.balance(&h.lps[0]), bal_before + amount);
            assert_eq!(pool.shares_of(&h.lps[0]), lp0_shares - req);
        } else {
            assert!(res.is_err(), "withdraw beyond NAV/cash/shares was accepted");
            assert_eq!(pool.shares_of(&h.lps[0]), lp0_shares);
            assert_eq!(h.balance(&h.lps[0]), bal_before);
        }
        h.check_invariants("withdraw NAV test");
    }
}
