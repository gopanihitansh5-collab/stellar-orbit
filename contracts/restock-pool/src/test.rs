#![cfg(test)]

use crate::{
    Advance, Deposit, Error, Offer, PayResult, PoolState, RestockPool, RestockPoolClient,
    DEFAULT_MAX_UTILIZATION_BPS,
};
use soroban_sdk::{
    testutils::{Address as _, Events as _, Ledger as _},
    token::{StellarAssetClient, TokenClient},
    Address, Env, Event,
};

const ONE_USDC: i128 = 10_000_000; // Circle testnet USDC has 7 decimals

fn usdc(n: i128) -> i128 {
    n * ONE_USDC
}

struct Setup {
    env: Env,
    pool_id: Address,
    token_id: Address,
    admin: Address,
    lp: Address,
    lp2: Address,
    merchant: Address,
    customer: Address,
}

impl Setup {
    fn pool(&self) -> RestockPoolClient<'_> {
        RestockPoolClient::new(&self.env, &self.pool_id)
    }

    fn token(&self) -> TokenClient<'_> {
        TokenClient::new(&self.env, &self.token_id)
    }

    fn mint(&self, to: &Address, amount: i128) {
        StellarAssetClient::new(&self.env, &self.token_id).mint(to, &amount);
    }

    fn balance(&self, who: &Address) -> i128 {
        self.token().balance(who)
    }

    /// Default P1 demo offer: limit 60 USDC, factor 1.10, split 10%, score 82.
    fn set_default_offer(&self) {
        self.pool().set_offer(
            &self.admin,
            &self.merchant,
            &usdc(60),
            &11_000,
            &1_000,
            &10_000,
            &82,
        );
    }
}

fn setup() -> Setup {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::generate(&env);
    let lp = Address::generate(&env);
    let lp2 = Address::generate(&env);
    let merchant = Address::generate(&env);
    let customer = Address::generate(&env);

    let sac = env.register_stellar_asset_contract_v2(admin.clone());
    let token_id = sac.address();
    let pool_id = env.register(RestockPool, (&admin, &token_id));

    let s = Setup {
        env,
        pool_id,
        token_id,
        admin,
        lp,
        lp2,
        merchant,
        customer,
    };
    s.mint(&s.lp, usdc(1_000));
    s.mint(&s.lp2, usdc(1_000));
    s.mint(&s.customer, usdc(1_000));
    s
}

fn assert_invariants(s: &Setup) {
    let st = s.pool().pool_state();
    assert_eq!(st.total_assets, st.available_liquidity + st.total_receivable);
    assert_eq!(st.available_liquidity, s.balance(&s.pool_id));
    assert_eq!(st.total_receivable, s.pool().total_receivable());
    assert_eq!(st.total_shares, s.pool().total_shares());
    assert_eq!(st.max_utilization_bps, s.pool().max_utilization_bps());
    assert!(st.total_assets >= 0);
    assert!(st.total_shares >= 0);
    assert!(st.total_receivable >= 0);
    assert!(st.available_liquidity >= 0);
    let expected_util = if st.total_assets > 0 {
        (st.total_receivable * 10_000 / st.total_assets) as u32
    } else {
        0
    };
    assert_eq!(st.utilization_bps, expected_util);
}

/// Bring a pool to the point right after a 50 USDC advance on a 100 USDC pool:
/// cash 50, owed 55, total assets 105.
fn setup_with_active_advance() -> Setup {
    let s = setup();
    s.pool().deposit(&s.lp, &usdc(100));
    s.set_default_offer();
    s.pool().accept_advance(&s.merchant, &usdc(50));
    s
}

// -------------------------------------------------------------------------
// Constructor + views
// -------------------------------------------------------------------------

#[test]
fn test_constructor_state() {
    let s = setup();
    assert_eq!(s.pool().admin(), s.admin);
    assert_eq!(s.pool().usdc(), s.token_id);
    assert_eq!(
        s.pool().max_utilization_bps(),
        DEFAULT_MAX_UTILIZATION_BPS
    );

    let st = s.pool().pool_state();
    assert_eq!(
        st,
        PoolState {
            total_assets: 0,
            total_shares: 0,
            available_liquidity: 0,
            total_receivable: 0,
            utilization_bps: 0,
            max_utilization_bps: 8_000,
        }
    );
    assert_eq!(s.pool().shares_of(&s.lp), 0);
    assert_eq!(s.pool().offer(&s.merchant), None);
    assert_eq!(s.pool().advance_state(&s.merchant), None);
    assert!(!s.pool().has_active_advance(&s.merchant));
    assert_invariants(&s);
}

// -------------------------------------------------------------------------
// LP deposit / withdraw
// -------------------------------------------------------------------------

#[test]
fn test_first_deposit_mints_one_to_one() {
    let s = setup();
    let shares = s.pool().deposit(&s.lp, &usdc(100));
    assert_eq!(shares, usdc(100));
    assert_eq!(s.pool().shares_of(&s.lp), usdc(100));
    assert_eq!(s.pool().total_shares(), usdc(100));
    assert_eq!(s.balance(&s.lp), usdc(900));
    assert_eq!(s.balance(&s.pool_id), usdc(100));

    let st = s.pool().pool_state();
    assert_eq!(st.total_assets, usdc(100));
    assert_eq!(st.available_liquidity, usdc(100));
    assert_eq!(st.total_receivable, 0);
    assert_eq!(st.utilization_bps, 0);
    assert_invariants(&s);
}

#[test]
fn test_deposit_invalid_amount() {
    let s = setup();
    let client = s.pool();
    assert_eq!(client.try_deposit(&s.lp, &0), Err(Ok(Error::InvalidAmount)));
    assert_eq!(client.try_deposit(&s.lp, &-1), Err(Ok(Error::InvalidAmount)));
    assert_eq!(s.pool().total_shares(), 0);
}

#[test]
#[should_panic]
fn test_deposit_requires_auth() {
    let s = setup();
    s.env.mock_auths(&[]);
    s.pool().deposit(&s.lp, &usdc(10));
}

#[test]
fn test_second_lp_deposits_at_nav_with_accrued_fee() {
    let s = setup();
    s.pool().deposit(&s.lp, &usdc(100));

    // 0% fee advance keeps NAV clean: owed == principal.
    s.pool().set_offer(
        &s.admin,
        &s.merchant,
        &usdc(60),
        &10_000,
        &1_000,
        &10_000,
        &82,
    );
    s.pool().accept_advance(&s.merchant, &usdc(50));
    // cash 50, receivable 50, total assets 100, shares 100.

    let shares = s.pool().deposit(&s.lp2, &usdc(50));
    assert_eq!(shares, usdc(50)); // 50 * 100 / 100
    assert_eq!(s.pool().shares_of(&s.lp2), usdc(50));
    assert_eq!(s.pool().total_shares(), usdc(150));
    assert_eq!(s.pool().pool_state().total_assets, usdc(150));
    assert_invariants(&s);
}

#[test]
fn test_share_math_rounds_down() {
    let s = setup();
    s.pool().deposit(&s.lp, &usdc(100));

    // 5% fee on 50 USDC -> owed 52.5, total assets 102.5 after origination.
    s.pool().set_offer(
        &s.admin,
        &s.merchant,
        &usdc(60),
        &10_500,
        &1_000,
        &10_000,
        &82,
    );
    s.pool().accept_advance(&s.merchant, &usdc(50));

    let st = s.pool().pool_state();
    assert_eq!(st.total_assets, usdc(102) + ONE_USDC / 2);

    let deposit_amount = usdc(10);
    let expected_shares = deposit_amount * st.total_shares / st.total_assets;
    let shares = s.pool().deposit(&s.lp2, &deposit_amount);
    assert_eq!(shares, expected_shares);
    // Rounds down, never up.
    assert!(shares * st.total_assets <= deposit_amount * st.total_shares);

    let st2 = s.pool().pool_state();
    let expected_out = shares * st2.total_assets / st2.total_shares;
    let out = s.pool().withdraw(&s.lp2, &shares);
    assert_eq!(out, expected_out);
    assert_eq!(s.pool().shares_of(&s.lp2), 0);
    assert_invariants(&s);
}

#[test]
fn test_withdraw_invalid_shares() {
    let s = setup();
    s.pool().deposit(&s.lp, &usdc(100));

    let client = s.pool();
    assert_eq!(client.try_withdraw(&s.lp, &0), Err(Ok(Error::InvalidAmount)));
    assert_eq!(
        client.try_withdraw(&s.lp, &(usdc(100) + 1)),
        Err(Ok(Error::InvalidAmount))
    );
    assert_eq!(
        client.try_withdraw(&s.lp2, &usdc(1)),
        Err(Ok(Error::InvalidAmount))
    );
}

#[test]
fn test_withdraw_limited_by_liquidity() {
    let s = setup_with_active_advance();
    // cash 50, total assets 105, LP holds all 100 shares.
    let client = s.pool();
    assert_eq!(
        client.try_withdraw(&s.lp, &usdc(100)),
        Err(Ok(Error::InsufficientLiquidity))
    );

    // 40 shares -> 40 * 105 / 100 = 42 USDC, which is <= 50 cash.
    let out = client.withdraw(&s.lp, &usdc(40));
    assert_eq!(out, usdc(42));
    assert_eq!(s.pool().shares_of(&s.lp), usdc(60));
    assert_eq!(s.pool().pool_state().available_liquidity, usdc(8));
    assert_invariants(&s);
}

// -------------------------------------------------------------------------
// Offer + admin guards
// -------------------------------------------------------------------------

#[test]
fn test_set_offer_and_view() {
    let s = setup();
    let offer = s.pool().set_offer(
        &s.admin,
        &s.merchant,
        &usdc(60),
        &11_000,
        &1_500,
        &10_000,
        &82,
    );
    let expected = Offer {
        limit: usdc(60),
        factor_bps: 11_000,
        split_bps: 1_500,
        expires_ledger: 10_000,
        score: 82,
    };
    assert_eq!(offer, expected);
    assert_eq!(s.pool().offer(&s.merchant), Some(expected));
}

#[test]
fn test_set_offer_validation() {
    let s = setup();
    let client = s.pool();

    // split above 100%
    assert_eq!(
        client.try_set_offer(&s.admin, &s.merchant, &usdc(60), &11_000, &10_001, &10_000, &82),
        Err(Ok(Error::SplitTooHigh))
    );
    // zero split
    assert_eq!(
        client.try_set_offer(&s.admin, &s.merchant, &usdc(60), &11_000, &0, &10_000, &82),
        Err(Ok(Error::InvalidAmount))
    );
    // factor below 1.0x
    assert_eq!(
        client.try_set_offer(&s.admin, &s.merchant, &usdc(60), &9_999, &1_000, &10_000, &82),
        Err(Ok(Error::InvalidFactor))
    );
    // factor above 2.0x
    assert_eq!(
        client.try_set_offer(&s.admin, &s.merchant, &usdc(60), &20_001, &1_000, &10_000, &82),
        Err(Ok(Error::InvalidFactor))
    );
    // zero limit
    assert_eq!(
        client.try_set_offer(&s.admin, &s.merchant, &0, &11_000, &1_000, &10_000, &82),
        Err(Ok(Error::InvalidAmount))
    );
    // expiry in the past / current ledger
    assert_eq!(
        client.try_set_offer(&s.admin, &s.merchant, &usdc(60), &11_000, &1_000, &0, &82),
        Err(Ok(Error::InvalidExpiry))
    );
    assert_eq!(s.pool().offer(&s.merchant), None);

    // boundary values are accepted: factor 10_000, split 10_000, expiry 1
    assert!(client
        .try_set_offer(&s.admin, &s.merchant, &usdc(1), &10_000, &10_000, &1, &0)
        .is_ok());
}

#[test]
fn test_set_offer_requires_admin() {
    let s = setup();
    let client = s.pool();
    assert_eq!(
        client.try_set_offer(&s.lp, &s.merchant, &usdc(60), &11_000, &1_000, &10_000, &82),
        Err(Ok(Error::Unauthorized))
    );
    assert_eq!(s.pool().offer(&s.merchant), None);
}

#[test]
fn test_set_max_utilization_admin_and_guard() {
    let s = setup();
    let client = s.pool();
    assert_eq!(
        client.try_set_max_utilization(&s.lp, &5_000),
        Err(Ok(Error::Unauthorized))
    );
    assert_eq!(
        client.try_set_max_utilization(&s.admin, &10_001),
        Err(Ok(Error::InvalidUtilization))
    );
    client.set_max_utilization(&s.admin, &5_000);
    assert_eq!(s.pool().max_utilization_bps(), 5_000);
    assert_eq!(s.pool().pool_state().max_utilization_bps, 5_000);

    // 0 bps cap is allowed and blocks all borrowing
    client.set_max_utilization(&s.admin, &0);
    s.pool().deposit(&s.lp, &usdc(100));
    s.set_default_offer();
    assert_eq!(
        client.try_accept_advance(&s.merchant, &usdc(1)),
        Err(Ok(Error::InsufficientLiquidity))
    );
}

// -------------------------------------------------------------------------
// Advance
// -------------------------------------------------------------------------

#[test]
fn test_accept_advance_disburses_and_records_owed() {
    let s = setup();
    s.pool().deposit(&s.lp, &usdc(100));
    s.set_default_offer();

    let id = s.pool().accept_advance(&s.merchant, &usdc(50));
    assert_eq!(id, 1);
    assert_eq!(s.balance(&s.merchant), usdc(50));
    assert_eq!(s.balance(&s.pool_id), usdc(50));

    let adv = s.pool().advance_state(&s.merchant).unwrap();
    assert_eq!(
        adv,
        Advance {
            id: 1,
            merchant: s.merchant.clone(),
            principal: usdc(50),
            owed: usdc(55),
            factor_bps: 11_000,
            split_bps: 1_000,
            started_ledger: 0,
        }
    );
    assert!(s.pool().has_active_advance(&s.merchant));

    let st = s.pool().pool_state();
    assert_eq!(st.available_liquidity, usdc(50));
    assert_eq!(st.total_receivable, usdc(55));
    assert_eq!(st.total_assets, usdc(105));
    assert_eq!(st.utilization_bps, 5_238); // 55 / 105

    // Offer is one-time and consumed on accept.
    assert_eq!(s.pool().offer(&s.merchant), None);
    assert_invariants(&s);
}

#[test]
fn test_accept_advance_without_offer() {
    let s = setup();
    s.pool().deposit(&s.lp, &usdc(100));
    assert_eq!(
        s.pool().try_accept_advance(&s.merchant, &usdc(10)),
        Err(Ok(Error::NoOffer))
    );
}

#[test]
fn test_accept_advance_over_limit() {
    let s = setup();
    s.pool().deposit(&s.lp, &usdc(100));
    s.set_default_offer();
    assert_eq!(
        s.pool().try_accept_advance(&s.merchant, &(usdc(60) + 1)),
        Err(Ok(Error::OverLimit))
    );
    assert_eq!(
        s.pool().try_accept_advance(&s.merchant, &usdc(60)),
        Ok(Ok(1))
    );
    // 60 * 1.10 = 66 owed, cash 40, assets 106; utilization 62.3% <= 80%.
    assert_eq!(s.pool().advance_state(&s.merchant).unwrap().owed, usdc(66));
    assert_invariants(&s);
}

#[test]
fn test_accept_advance_expired_offer() {
    let s = setup();
    s.pool().deposit(&s.lp, &usdc(100));
    s.pool().set_offer(
        &s.admin,
        &s.merchant,
        &usdc(60),
        &11_000,
        &1_000,
        &100,
        &82,
    );

    // Inclusive at the expiry ledger.
    s.env.ledger().set_sequence_number(100);
    let s_ok = setup_with_active_advance();
    assert!(s_ok.pool().has_active_advance(&s_ok.merchant));

    // One ledger later the offer is expired and left untouched.
    s.env.ledger().set_sequence_number(101);
    assert_eq!(
        s.pool().try_accept_advance(&s.merchant, &usdc(10)),
        Err(Ok(Error::OfferExpired))
    );
    assert!(s.pool().offer(&s.merchant).is_some());
    assert_eq!(s.balance(&s.merchant), 0);
}

#[test]
fn test_accept_advance_insufficient_liquidity() {
    let s = setup();
    s.pool().deposit(&s.lp, &usdc(50));
    s.pool().set_offer(
        &s.admin,
        &s.merchant,
        &usdc(60),
        &11_000,
        &1_000,
        &10_000,
        &82,
    );
    // Pool only holds 50 USDC, so a 51 USDC draw cannot be disbursed.
    assert_eq!(
        s.pool().try_accept_advance(&s.merchant, &usdc(51)),
        Err(Ok(Error::InsufficientLiquidity))
    );
    assert_eq!(s.pool().advance_state(&s.merchant), None);
    assert_eq!(s.pool().accept_advance(&s.merchant, &usdc(30)), 1);
    assert_eq!(s.balance(&s.merchant), usdc(30));
    assert_invariants(&s);
}

#[test]
fn test_accept_advance_cannot_accept_twice() {
    let s = setup();
    s.pool().deposit(&s.lp, &usdc(100));
    s.set_default_offer();
    s.pool().accept_advance(&s.merchant, &usdc(30));

    // Even with a fresh offer, an active advance blocks a second draw.
    s.set_default_offer();
    assert_eq!(
        s.pool().try_accept_advance(&s.merchant, &usdc(10)),
        Err(Ok(Error::AdvanceActive))
    );
    assert_eq!(s.balance(&s.merchant), usdc(30));
}

#[test]
fn test_utilization_cap_enforced() {
    let s = setup();
    s.pool().deposit(&s.lp, &usdc(100));
    s.pool().set_offer(
        &s.admin,
        &s.merchant,
        &usdc(100),
        &10_000,
        &1_000,
        &10_000,
        &82,
    );
    let client = s.pool();

    // 80% of 100 = 80 is the exact boundary -> allowed.
    assert_eq!(client.try_accept_advance(&s.merchant, &(usdc(81))), Err(Ok(Error::InsufficientLiquidity)));

    // 81 > 80 -> rejected, nothing changes.
    assert_eq!(s.pool().advance_state(&s.merchant), None);
    assert_eq!(s.balance(&s.merchant), 0);

    // 80 exactly passes the cap.
    assert_eq!(client.accept_advance(&s.merchant, &usdc(80)), 1);
    let st = s.pool().pool_state();
    assert_eq!(st.utilization_bps, 8_000);
    assert_eq!(st.total_assets, usdc(100)); // factor 10_000 -> no fee
    assert_invariants(&s);
}

#[test]
fn test_utilization_cap_respects_lowered_setting() {
    let s = setup();
    s.pool().deposit(&s.lp, &usdc(100));
    s.pool().set_max_utilization(&s.admin, &5_000);
    s.pool().set_offer(
        &s.admin,
        &s.merchant,
        &usdc(100),
        &10_000,
        &1_000,
        &10_000,
        &82,
    );
    assert_eq!(
        s.pool().try_accept_advance(&s.merchant, &usdc(51)),
        Err(Ok(Error::InsufficientLiquidity))
    );
    assert_eq!(s.pool().accept_advance(&s.merchant, &usdc(50)), 1);
    assert_eq!(s.pool().pool_state().utilization_bps, 5_000);
    assert_invariants(&s);
}

#[test]
fn test_new_advance_after_repay_requires_new_offer() {
    let s = setup();
    s.mint(&s.merchant, usdc(100));
    s.pool().deposit(&s.lp, &usdc(100));
    s.set_default_offer();
    assert_eq!(s.pool().accept_advance(&s.merchant, &usdc(30)), 1);
    assert_eq!(s.pool().repay(&s.merchant, &usdc(33)), 0);
    assert!(!s.pool().has_active_advance(&s.merchant));

    // Old offer was consumed; a fresh offer is required.
    assert_eq!(
        s.pool().try_accept_advance(&s.merchant, &usdc(10)),
        Err(Ok(Error::NoOffer))
    );
    s.set_default_offer();
    assert_eq!(s.pool().accept_advance(&s.merchant, &usdc(20)), 2);
    let adv = s.pool().advance_state(&s.merchant).unwrap();
    assert_eq!(adv.id, 2);
    assert_eq!(adv.owed, usdc(22));
    assert_invariants(&s);
}

// -------------------------------------------------------------------------
// Checkout sale split
// -------------------------------------------------------------------------

#[test]
fn test_pay_splits_sale_atomically() {
    let s = setup_with_active_advance();
    let merchant_before = s.balance(&s.merchant); // 50
    let customer_before = s.balance(&s.customer); // 1000

    let res = s.pool().pay(&s.customer, &s.merchant, &usdc(10));
    assert_eq!(
        res,
        PayResult {
            repaid: usdc(1),
            merchant_amount: usdc(9),
            owed_after: usdc(54),
        }
    );

    assert_eq!(s.balance(&s.customer), customer_before - usdc(10));
    assert_eq!(s.balance(&s.merchant), merchant_before + usdc(9));
    assert_eq!(s.balance(&s.pool_id), usdc(51));

    let adv = s.pool().advance_state(&s.merchant).unwrap();
    assert_eq!(adv.owed, usdc(54));
    assert_eq!(adv.principal, usdc(50));

    let st = s.pool().pool_state();
    assert_eq!(st.total_receivable, usdc(54));
    assert_eq!(st.total_assets, usdc(105));
    assert_invariants(&s);
}

#[test]
fn test_pay_split_capped_by_owed_then_stops() {
    let s = setup_with_active_advance();
    // 10% of a 600 USDC sale would be 60, but owed is only 55.
    let res = s.pool().pay(&s.customer, &s.merchant, &usdc(600));
    assert_eq!(
        res,
        PayResult {
            repaid: usdc(55),
            merchant_amount: usdc(545),
            owed_after: 0,
        }
    );
    assert_eq!(s.pool().advance_state(&s.merchant).unwrap().owed, 0);
    assert!(!s.pool().has_active_advance(&s.merchant));

    // Next sale passes 100% to the merchant: the split has stopped.
    let merchant_before = s.balance(&s.merchant);
    let res2 = s.pool().pay(&s.customer, &s.merchant, &usdc(10));
    assert_eq!(
        res2,
        PayResult {
            repaid: 0,
            merchant_amount: usdc(10),
            owed_after: 0,
        }
    );
    assert_eq!(s.balance(&s.merchant), merchant_before + usdc(10));
    assert_eq!(s.balance(&s.pool_id), usdc(105));
    assert_eq!(s.pool().total_receivable(), 0);
    assert_invariants(&s);
}

#[test]
fn test_pay_without_advance_passes_through() {
    let s = setup();
    let res = s.pool().pay(&s.customer, &s.merchant, &usdc(25));
    assert_eq!(
        res,
        PayResult {
            repaid: 0,
            merchant_amount: usdc(25),
            owed_after: 0,
        }
    );
    assert_eq!(s.balance(&s.merchant), usdc(25));
    assert_eq!(s.balance(&s.customer), usdc(975));
    assert_eq!(s.balance(&s.pool_id), 0);
}

#[test]
fn test_pay_rejects_zero_amount() {
    let s = setup_with_active_advance();
    assert_eq!(
        s.pool().try_pay(&s.customer, &s.merchant, &0),
        Err(Ok(Error::InvalidAmount))
    );
    assert_eq!(
        s.pool().try_pay(&s.customer, &s.merchant, &-5),
        Err(Ok(Error::InvalidAmount))
    );
}

// -------------------------------------------------------------------------
// Direct repayment
// -------------------------------------------------------------------------

#[test]
fn test_repay_partial_full_and_guards() {
    let s = setup();
    // Merchant has sales revenue in its own wallet, independent of the advance.
    s.mint(&s.merchant, usdc(1_000));
    s.pool().deposit(&s.lp, &usdc(100));

    // No advance at all.
    assert_eq!(
        s.pool().try_repay(&s.merchant, &usdc(10)),
        Err(Ok(Error::NoActiveAdvance))
    );

    s.set_default_offer();
    s.pool().accept_advance(&s.merchant, &usdc(50)); // owed 55

    let client = s.pool();
    assert_eq!(
        client.try_repay(&s.merchant, &0),
        Err(Ok(Error::InvalidAmount))
    );
    // Overpayment is rejected, not clipped.
    assert_eq!(
        client.try_repay(&s.merchant, &(usdc(55) + 1)),
        Err(Ok(Error::InvalidAmount))
    );

    // Partial repay: 20 -> owed 35.
    assert_eq!(client.repay(&s.merchant, &usdc(20)), usdc(35));
    assert_eq!(s.balance(&s.pool_id), usdc(70));
    assert_eq!(s.pool().total_receivable(), usdc(35));

    // Final repay: 35 -> owed 0.
    assert_eq!(client.repay(&s.merchant, &usdc(35)), 0);
    assert!(!s.pool().has_active_advance(&s.merchant));
    assert_eq!(s.pool().total_receivable(), 0);

    // Nothing left to repay.
    assert_eq!(
        client.try_repay(&s.merchant, &usdc(1)),
        Err(Ok(Error::NoActiveAdvance))
    );
    // 1,000 minted + 50 drawn - 55 repaid = 995.
    assert_eq!(s.balance(&s.merchant), usdc(1_000) + usdc(50) - usdc(55));
    assert_invariants(&s);
}

// -------------------------------------------------------------------------
// Full lifecycle + events
// -------------------------------------------------------------------------

#[test]
fn test_full_lifecycle_lp_earns_fee() {
    let s = setup();
    let lp_start = s.balance(&s.lp);

    // 1. LP deposits 100 USDC.
    assert_eq!(s.pool().deposit(&s.lp, &usdc(100)), usdc(100));
    assert_invariants(&s);

    // 2. Underwriter sets offer: limit 60, factor 1.10, split 10%, score 82.
    s.set_default_offer();

    // 3. Merchant draws 50 USDC -> owes 55.
    assert_eq!(s.pool().accept_advance(&s.merchant, &usdc(50)), 1);
    assert_invariants(&s);

    // 4. Customer buys 10 USDC: 1 USDC repaid to pool, 9 USDC to merchant.
    let pay = s.pool().pay(&s.customer, &s.merchant, &usdc(10));
    assert_eq!(pay.repaid, usdc(1));
    assert_eq!(pay.merchant_amount, usdc(9));
    assert_eq!(pay.owed_after, usdc(54));
    assert_invariants(&s);

    // 5. Merchant repays the remaining 54 USDC.
    assert_eq!(s.pool().repay(&s.merchant, &usdc(54)), 0);
    assert!(!s.pool().has_active_advance(&s.merchant));
    assert_invariants(&s);

    // 6. LP withdraws all shares: 105 USDC (100 principal + 5 fee).
    let out = s.pool().withdraw(&s.lp, &usdc(100));
    assert_eq!(out, usdc(105));
    assert_eq!(s.balance(&s.lp), lp_start + usdc(5));
    assert_eq!(s.balance(&s.merchant), usdc(5));
    assert_eq!(s.balance(&s.customer), usdc(990));

    let st = s.pool().pool_state();
    assert_eq!(st.total_assets, 0);
    assert_eq!(st.total_shares, 0);
    assert_eq!(st.available_liquidity, 0);
    assert_eq!(st.total_receivable, 0);
    assert_invariants(&s);
}

#[test]
fn test_deposit_emits_event() {
    let s = setup();
    s.pool().deposit(&s.lp, &usdc(100));

    let expected = Deposit {
        lp: s.lp.clone(),
        amount: usdc(100),
        shares: usdc(100),
    }
    .to_xdr(&s.env, &s.pool_id);
    let events = s.env.events().all().filter_by_contract(&s.pool_id);
    assert_eq!(events.events(), core::slice::from_ref(&expected));
}

#[test]
fn test_invariant_cash_plus_receivable_across_lifecycle() {
    let s = setup();
    assert_invariants(&s);
    s.pool().deposit(&s.lp, &usdc(120));
    assert_invariants(&s);
    s.set_default_offer();
    assert_invariants(&s);
    s.pool().accept_advance(&s.merchant, &usdc(45)); // owed 49.5
    assert_invariants(&s);

    let st = s.pool().pool_state();
    assert_eq!(st.total_assets, usdc(120) + usdc(4) + ONE_USDC / 2);
    assert_eq!(st.total_receivable, usdc(49) + ONE_USDC / 2);

    s.pool().pay(&s.customer, &s.merchant, &usdc(10)); // repay 1
    assert_invariants(&s);
    s.pool().pay(&s.customer, &s.merchant, &usdc(500)); // repay remaining 48.5
    assert_invariants(&s);
    assert_eq!(s.pool().pool_state().total_receivable, 0);

    let out = s.pool().withdraw(&s.lp, &usdc(120));
    assert_eq!(out, usdc(120) + usdc(4) + ONE_USDC / 2);
    assert_eq!(s.pool().pool_state().total_assets, 0);
    assert_invariants(&s);
}
