use anchor_lang::prelude::*;
use crate::state::StakeState;
use crate::errors::CustomError;

#[derive(Accounts)]
pub struct CloseStakeState<'info> {
    #[account(mut, close = authority, has_one = authority)]
    pub stake_state: Account<'info, StakeState>,

    #[account(mut)]
    pub authority: Signer<'info>,
}

pub fn close_stake_state(ctx: Context<CloseStakeState>) -> Result<()> {
    require!(
        ctx.accounts.stake_state.active_users == 0,
        CustomError::ActiveUsersExist
    );

    Ok(())
}