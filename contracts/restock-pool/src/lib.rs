#![no_std]

//! RestockPool — merchant working-capital pool for Stellar.
//!
//! Lenders (LPs) deposit a SEP-41 stablecoin (Circle testnet USDC) and receive
//! shares. An admin/underwriter publishes a per-merchant offer; the merchant
//! accepts it to draw an advance. Every checkout sale routed through `pay`
//! splits atomically: the lender pool is repaid first (up to `owed`), the
//! merchant receives the remainder. Once `owed == 0` the split stops and sales
//! pass through 100% to the merchant.
//!
//! Accounting invariants:
//! - `total_assets = usdc_balance_in_contract + total_receivable`
//! - `total_receivable = sum of owed across active advances`
//! - shares are minted and burned at NAV (`total_assets / total_shares`)
//! - a merchant has at most one active advance (`owed > 0`)
//! - advances never push utilization above `max_utilization_bps` (default 8,000)
//! - `repay <= owed` and `repay <= sale`, enforced by construction

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token::TokenClient, Address,
    Env,
};

pub const DEFAULT_MAX_UTILIZATION_BPS: u32 = 8_000;
pub const MAX_UTILIZATION_BPS: u32 = 10_000;
pub const BPS_DENOMINATOR: i128 = 10_000;
pub const MIN_FACTOR_BPS: u32 = 10_000;
pub const MAX_FACTOR_BPS: u32 = 20_000;
pub const TTL_THRESHOLD: u32 = 1_000;
pub const TTL_EXTEND: u32 = 100_000;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// Caller is not the configured admin.
    Unauthorized = 1,
    /// Amount, share count, limit or repayment is invalid (including repay > owed).
    InvalidAmount = 2,
    /// Factor outside the allowed range (10,000..=20,000 bps).
    InvalidFactor = 3,
    /// Repayment split above 10,000 bps (100% of a sale).
    SplitTooHigh = 4,
    /// No offer exists for this merchant.
    NoOffer = 5,
    /// Offer expiry ledger has passed.
    OfferExpired = 6,
    /// Requested amount exceeds the offer limit.
    OverLimit = 7,
    /// Merchant already has an active (owed > 0) advance.
    AdvanceActive = 8,
    /// Merchant has no active advance to repay.
    NoActiveAdvance = 9,
    /// Pool cash or utilizable liquidity is insufficient.
    InsufficientLiquidity = 10,
    /// Max utilization outside 0..=10,000 bps.
    InvalidUtilization = 11,
    /// Offer expiry must be in the future.
    InvalidExpiry = 12,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Admin,
    Usdc,
    MaxUtilizationBps,
    TotalShares,
    TotalReceivable,
    NextAdvanceId,
    Offer(Address),
    Advance(Address),
    Shares(Address),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Offer {
    pub limit: i128,
    pub factor_bps: u32,
    pub split_bps: u32,
    pub expires_ledger: u32,
    pub score: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Advance {
    pub id: u64,
    pub merchant: Address,
    pub principal: i128,
    pub owed: i128,
    pub factor_bps: u32,
    pub split_bps: u32,
    pub started_ledger: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PoolState {
    pub total_assets: i128,
    pub total_shares: i128,
    pub available_liquidity: i128,
    pub total_receivable: i128,
    pub utilization_bps: u32,
    pub max_utilization_bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PayResult {
    pub repaid: i128,
    pub merchant_amount: i128,
    pub owed_after: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Deposit {
    #[topic]
    pub lp: Address,
    pub amount: i128,
    pub shares: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Withdraw {
    #[topic]
    pub lp: Address,
    pub shares: i128,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OfferSet {
    #[topic]
    pub merchant: Address,
    pub limit: i128,
    pub factor_bps: u32,
    pub split_bps: u32,
    pub expires_ledger: u32,
    pub score: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AdvanceAccepted {
    pub id: u64,
    #[topic]
    pub merchant: Address,
    pub principal: i128,
    pub owed: i128,
    pub factor_bps: u32,
    pub split_bps: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SalePaid {
    pub advance_id: u64,
    #[topic]
    pub customer: Address,
    #[topic]
    pub merchant: Address,
    pub amount: i128,
    pub repaid: i128,
    pub merchant_amount: i128,
    pub owed_after: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Repaid {
    #[topic]
    pub merchant: Address,
    pub amount: i128,
    pub owed_after: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MaxUtilizationSet {
    pub bps: u32,
}

#[contract]
pub struct RestockPool;

#[contractimpl]
impl RestockPool {
    // ---------------------------------------------------------------------
    // Construction
    // ---------------------------------------------------------------------

    /// Deploy the pool for `admin` and the SEP-41 token `usdc`.
    pub fn __constructor(env: Env, admin: Address, usdc: Address) {
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Usdc, &usdc);
        env.storage()
            .instance()
            .set(&DataKey::MaxUtilizationBps, &DEFAULT_MAX_UTILIZATION_BPS);
        env.storage().instance().set(&DataKey::TotalShares, &0i128);
        env.storage().instance().set(&DataKey::TotalReceivable, &0i128);
        env.storage().instance().set(&DataKey::NextAdvanceId, &1u64);
        bump_instance(&env);
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    pub fn admin(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Admin).unwrap()
    }

    pub fn usdc(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Usdc).unwrap()
    }

    pub fn max_utilization_bps(env: Env) -> u32 {
        get_max_utilization(&env)
    }

    pub fn pool_state(env: Env) -> PoolState {
        let available = token_client(&env).balance(&env.current_contract_address());
        let receivable = get_total_receivable(&env);
        let total_assets = available + receivable;
        let utilization_bps = if total_assets > 0 {
            (receivable * BPS_DENOMINATOR / total_assets) as u32
        } else {
            0
        };
        PoolState {
            total_assets,
            total_shares: get_total_shares(&env),
            available_liquidity: available,
            total_receivable: receivable,
            utilization_bps,
            max_utilization_bps: get_max_utilization(&env),
        }
    }

    pub fn offer(env: Env, merchant: Address) -> Option<Offer> {
        env.storage().persistent().get(&DataKey::Offer(merchant))
    }

    pub fn advance_state(env: Env, merchant: Address) -> Option<Advance> {
        env.storage().persistent().get(&DataKey::Advance(merchant))
    }

    pub fn has_active_advance(env: Env, merchant: Address) -> bool {
        match Self::advance_state(env, merchant) {
            Some(a) => a.owed > 0,
            None => false,
        }
    }

    pub fn shares_of(env: Env, lp: Address) -> i128 {
        env.storage()
            .persistent()
            .get(&DataKey::Shares(lp))
            .unwrap_or(0)
    }

    pub fn total_shares(env: Env) -> i128 {
        get_total_shares(&env)
    }

    pub fn total_receivable(env: Env) -> i128 {
        get_total_receivable(&env)
    }

    // ---------------------------------------------------------------------
    // Admin
    // ---------------------------------------------------------------------

    /// Admin sets the maximum share of pool assets that may be outstanding.
    pub fn set_max_utilization(env: Env, admin: Address, bps: u32) -> Result<(), Error> {
        admin.require_auth();
        require_admin(&env, &admin)?;
        if bps > MAX_UTILIZATION_BPS {
            return Err(Error::InvalidUtilization);
        }
        env.storage().instance().set(&DataKey::MaxUtilizationBps, &bps);
        MaxUtilizationSet { bps }.publish(&env);
        Ok(())
    }

    /// Admin/underwriter publishes a one-time offer for a merchant.
    ///
    /// `limit`: maximum principal in token base units.
    /// `factor_bps`: total repayment as bps of principal (10,000 = 0% fee, max 20,000).
    /// `split_bps`: share of each sale routed to the pool while an advance is active.
    /// `expires_ledger`: last ledger at which the merchant can accept.
    pub fn set_offer(
        env: Env,
        admin: Address,
        merchant: Address,
        limit: i128,
        factor_bps: u32,
        split_bps: u32,
        expires_ledger: u32,
        score: u32,
    ) -> Result<Offer, Error> {
        admin.require_auth();
        require_admin(&env, &admin)?;
        if limit <= 0 {
            return Err(Error::InvalidAmount);
        }
        if !(MIN_FACTOR_BPS..=MAX_FACTOR_BPS).contains(&factor_bps) {
            return Err(Error::InvalidFactor);
        }
        if split_bps > MAX_UTILIZATION_BPS {
            return Err(Error::SplitTooHigh);
        }
        if split_bps == 0 {
            return Err(Error::InvalidAmount);
        }
        if expires_ledger <= env.ledger().sequence() {
            return Err(Error::InvalidExpiry);
        }

        let offer = Offer {
            limit,
            factor_bps,
            split_bps,
            expires_ledger,
            score,
        };
        let key = DataKey::Offer(merchant.clone());
        env.storage().persistent().set(&key, &offer);
        bump_persistent(&env, &key);

        OfferSet {
            merchant,
            limit,
            factor_bps,
            split_bps,
            expires_ledger,
            score,
        }
        .publish(&env);
        Ok(offer)
    }

    // ---------------------------------------------------------------------
    // Lender (LP) side
    // ---------------------------------------------------------------------

    /// Deposit `amount` of the pool token and mint shares at current NAV.
    pub fn deposit(env: Env, lp: Address, amount: i128) -> Result<i128, Error> {
        lp.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }

        let token = token_client(&env);
        let contract = env.current_contract_address();
        let cash = token.balance(&contract);
        let total_shares = get_total_shares(&env);
        let total_assets = cash + get_total_receivable(&env);

        let shares = if total_shares == 0 {
            amount
        } else {
            if total_assets <= 0 {
                return Err(Error::InvalidAmount);
            }
            amount
                .checked_mul(total_shares)
                .ok_or(Error::InvalidAmount)?
                / total_assets
        };
        if shares <= 0 {
            return Err(Error::InvalidAmount);
        }

        env.storage()
            .instance()
            .set(&DataKey::TotalShares, &(total_shares + shares));
        let lp_key = DataKey::Shares(lp.clone());
        let lp_shares = Self::shares_of(env.clone(), lp.clone());
        env.storage()
            .persistent()
            .set(&lp_key, &(lp_shares + shares));
        bump_persistent(&env, &lp_key);

        token.transfer(&lp, &contract, &amount);

        Deposit {
            lp,
            amount,
            shares,
        }
        .publish(&env);
        Ok(shares)
    }

    /// Burn `shares` and withdraw their NAV value, limited by pool liquidity.
    pub fn withdraw(env: Env, lp: Address, shares: i128) -> Result<i128, Error> {
        lp.require_auth();
        if shares <= 0 {
            return Err(Error::InvalidAmount);
        }
        let lp_shares = Self::shares_of(env.clone(), lp.clone());
        if shares > lp_shares {
            return Err(Error::InvalidAmount);
        }

        let token = token_client(&env);
        let contract = env.current_contract_address();
        let cash = token.balance(&contract);
        let total_shares = get_total_shares(&env);
        if total_shares <= 0 {
            return Err(Error::InvalidAmount);
        }
        let total_assets = cash + get_total_receivable(&env);
        let amount = shares
            .checked_mul(total_assets)
            .ok_or(Error::InvalidAmount)?
            / total_shares;
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if amount > cash {
            return Err(Error::InsufficientLiquidity);
        }

        env.storage()
            .instance()
            .set(&DataKey::TotalShares, &(total_shares - shares));
        let lp_key = DataKey::Shares(lp.clone());
        env.storage()
            .persistent()
            .set(&lp_key, &(lp_shares - shares));
        bump_persistent(&env, &lp_key);

        token.transfer(&contract, &lp, &amount);

        Withdraw {
            lp,
            shares,
            amount,
        }
        .publish(&env);
        Ok(amount)
    }

    // ---------------------------------------------------------------------
    // Merchant side
    // ---------------------------------------------------------------------

    /// Merchant accepts its offer and draws `amount` of the pool token.
    /// `owed = amount * factor_bps / 10_000` is recorded; the offer is consumed.
    pub fn accept_advance(env: Env, merchant: Address, amount: i128) -> Result<u64, Error> {
        merchant.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }

        let offer_key = DataKey::Offer(merchant.clone());
        let offer: Offer = env
            .storage()
            .persistent()
            .get(&offer_key)
            .ok_or(Error::NoOffer)?;
        if env.ledger().sequence() > offer.expires_ledger {
            return Err(Error::OfferExpired);
        }
        if amount > offer.limit {
            return Err(Error::OverLimit);
        }

        let advance_key = DataKey::Advance(merchant.clone());
        if let Some(existing) = env
            .storage()
            .persistent()
            .get::<DataKey, Advance>(&advance_key)
        {
            if existing.owed > 0 {
                return Err(Error::AdvanceActive);
            }
        }

        let owed = amount
            .checked_mul(offer.factor_bps as i128)
            .ok_or(Error::InvalidAmount)?
            / BPS_DENOMINATOR;

        let token = token_client(&env);
        let contract = env.current_contract_address();
        let cash = token.balance(&contract);
        if amount > cash {
            return Err(Error::InsufficientLiquidity);
        }

        let total_receivable = get_total_receivable(&env);
        let total_assets = cash + total_receivable;
        let fee = owed - amount;
        let new_receivable = total_receivable + owed;
        let new_total_assets = total_assets + fee;
        let max_util = get_max_utilization(&env);
        let lhs = new_receivable
            .checked_mul(BPS_DENOMINATOR)
            .ok_or(Error::InvalidAmount)?;
        let rhs = new_total_assets
            .checked_mul(max_util as i128)
            .ok_or(Error::InvalidAmount)?;
        if lhs > rhs {
            return Err(Error::InsufficientLiquidity);
        }

        let id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextAdvanceId)
            .unwrap_or(1);
        env.storage()
            .instance()
            .set(&DataKey::NextAdvanceId, &(id + 1));
        env.storage()
            .instance()
            .set(&DataKey::TotalReceivable, &new_receivable);

        let advance = Advance {
            id,
            merchant: merchant.clone(),
            principal: amount,
            owed,
            factor_bps: offer.factor_bps,
            split_bps: offer.split_bps,
            started_ledger: env.ledger().sequence(),
        };
        env.storage().persistent().set(&advance_key, &advance);
        bump_persistent(&env, &advance_key);
        env.storage().persistent().remove(&offer_key);

        token.transfer(&contract, &merchant, &amount);

        AdvanceAccepted {
            id,
            merchant,
            principal: amount,
            owed,
            factor_bps: offer.factor_bps,
            split_bps: offer.split_bps,
        }
        .publish(&env);
        Ok(id)
    }

    /// Customer pays `amount` at checkout. If the merchant has an active
    /// advance, `repaid = min(owed, amount * split_bps / 10_000)` goes to the
    /// pool and the rest to the merchant, atomically. With no active advance
    /// the sale passes 100% to the merchant.
    pub fn pay(
        env: Env,
        customer: Address,
        merchant: Address,
        amount: i128,
    ) -> Result<PayResult, Error> {
        customer.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }

        let token = token_client(&env);
        let contract = env.current_contract_address();
        let advance_key = DataKey::Advance(merchant.clone());

        let mut advance_id = 0u64;
        let mut repaid = 0i128;
        let mut owed_after = 0i128;

        if let Some(mut advance) = env
            .storage()
            .persistent()
            .get::<DataKey, Advance>(&advance_key)
        {
            advance_id = advance.id;
            owed_after = advance.owed;
            if advance.owed > 0 {
                let split = amount
                    .checked_mul(advance.split_bps as i128)
                    .ok_or(Error::InvalidAmount)?
                    / BPS_DENOMINATOR;
                repaid = split.min(advance.owed);
                owed_after = advance.owed - repaid;
                advance.owed = owed_after;
                env.storage().persistent().set(&advance_key, &advance);
                bump_persistent(&env, &advance_key);
                let receivable = get_total_receivable(&env);
                env.storage()
                    .instance()
                    .set(&DataKey::TotalReceivable, &(receivable - repaid));
            }
        }

        let merchant_amount = amount - repaid;
        if repaid > 0 {
            token.transfer(&customer, &contract, &repaid);
        }
        if merchant_amount > 0 {
            token.transfer(&customer, &merchant, &merchant_amount);
        }

        SalePaid {
            advance_id,
            customer,
            merchant,
            amount,
            repaid,
            merchant_amount,
            owed_after,
        }
        .publish(&env);

        Ok(PayResult {
            repaid,
            merchant_amount,
            owed_after,
        })
    }

    /// Merchant makes a direct repayment of `amount` (must be <= owed).
    pub fn repay(env: Env, merchant: Address, amount: i128) -> Result<i128, Error> {
        merchant.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }

        let advance_key = DataKey::Advance(merchant.clone());
        let mut advance: Advance = env
            .storage()
            .persistent()
            .get(&advance_key)
            .ok_or(Error::NoActiveAdvance)?;
        if advance.owed <= 0 {
            return Err(Error::NoActiveAdvance);
        }
        if amount > advance.owed {
            return Err(Error::InvalidAmount);
        }

        advance.owed -= amount;
        env.storage().persistent().set(&advance_key, &advance);
        bump_persistent(&env, &advance_key);
        let receivable = get_total_receivable(&env);
        env.storage()
            .instance()
            .set(&DataKey::TotalReceivable, &(receivable - amount));

        let token = token_client(&env);
        token.transfer(&merchant, &env.current_contract_address(), &amount);

        Repaid {
            merchant,
            amount,
            owed_after: advance.owed,
        }
        .publish(&env);
        Ok(advance.owed)
    }
}

// -------------------------------------------------------------------------
// Internal helpers
// -------------------------------------------------------------------------

fn token_client(env: &Env) -> TokenClient<'_> {
    let usdc: Address = env.storage().instance().get(&DataKey::Usdc).unwrap();
    TokenClient::new(env, &usdc)
}

fn require_admin(env: &Env, caller: &Address) -> Result<(), Error> {
    let admin: Address = env.storage().instance().get(&DataKey::Admin).unwrap();
    if caller != &admin {
        return Err(Error::Unauthorized);
    }
    Ok(())
}

fn get_total_shares(env: &Env) -> i128 {
    env.storage()
        .instance()
        .get(&DataKey::TotalShares)
        .unwrap_or(0)
}

fn get_total_receivable(env: &Env) -> i128 {
    env.storage()
        .instance()
        .get(&DataKey::TotalReceivable)
        .unwrap_or(0)
}

fn get_max_utilization(env: &Env) -> u32 {
    env.storage()
        .instance()
        .get(&DataKey::MaxUtilizationBps)
        .unwrap_or(DEFAULT_MAX_UTILIZATION_BPS)
}

fn bump_instance(env: &Env) {
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND);
}

fn bump_persistent(env: &Env, key: &DataKey) {
    env.storage()
        .persistent()
        .extend_ttl(key, TTL_THRESHOLD, TTL_EXTEND);
}

#[cfg(test)]
mod test;
