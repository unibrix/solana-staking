use anchor_lang::prelude::*;
#[constant]
pub const USER_STAKE_SEED: &str = "user_stake";

#[constant]
pub const STAKE_STATE_SEED: &str = "stake_state";

#[constant]
pub const REWARD_VAULT_SEED: &str = "reward_vault";

pub const ANCHOR_DISCRIMINATOR: usize = 8;

#[constant]
pub const SECONDS_IN_YEAR: u64 = 365 * 24 * 60 * 60;
