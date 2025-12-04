use anchor_lang::prelude::*;
use instructions::*;
pub mod instructions;
pub mod state;
pub mod errors;
mod constants;
#[cfg(test)]
mod tests;

declare_id!("11111111111111111111111111111111");

#[program]
pub mod spl_token_staking {
    use super::*;

    pub fn initialize_stake_state(ctx: Context<InitializeStakeState>, apr: u64) -> Result<()> {
        instructions::initialize_stake_state(ctx, apr)
    }

    pub fn stake(ctx: Context<Stake>, amount: u64, lock_period: i64) -> Result<()> {
        instructions::stake(ctx, amount, lock_period)
    }

    pub fn unstake(ctx: Context<Unstake>) -> Result<()> {
        instructions::unstake(ctx)
    }

    pub fn claim_reward(ctx: Context<ClaimReward>) -> Result<()> {
        instructions::claim_reward(ctx)
    }

    pub fn close_stake_state(ctx: Context<CloseStakeState>) -> Result<()> {
        instructions::close_stake_state(ctx)
    }
}