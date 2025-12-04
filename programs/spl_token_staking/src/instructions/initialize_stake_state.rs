use anchor_lang::prelude::*;
use crate::state::StakeState;
use crate::constants::*;
use crate::errors::CustomError;

#[derive(Accounts)]
pub struct InitializeStakeState<'info> {
    #[account(
        init, 
        payer = authority, 
        space = ANCHOR_DISCRIMINATOR + StakeState::INIT_SPACE,
        seeds = [STAKE_STATE_SEED.as_bytes()],
        bump
    )]
    pub stake_state: Account<'info, StakeState>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

pub fn initialize_stake_state(ctx: Context<InitializeStakeState>, apr: u64) -> Result<()> {
    require!(apr > 0, CustomError::InvalidApr);
    
    let state = &mut ctx.accounts.stake_state;
    state.apr = apr;
    state.authority = ctx.accounts.authority.key();
    state.active_users = 0;
    Ok(())
}