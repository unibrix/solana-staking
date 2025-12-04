use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token_interface::{ TokenAccount, Mint, TokenInterface, TransferChecked, self };
use crate::errors::CustomError;
use crate::state::{ StakeState, UserStakeAccount };
use crate::constants::*;

#[derive(Accounts)]
pub struct Stake<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(mut)]
    pub mint: InterfaceAccount<'info, Mint>,

    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = user,
        associated_token::token_program = token_program
    )]
    pub user_token_account: InterfaceAccount<'info, TokenAccount>,

    #[account(
        init,
        payer = user,
        space = ANCHOR_DISCRIMINATOR + UserStakeAccount::INIT_SPACE,
        seeds = [USER_STAKE_SEED.as_bytes(), user.key().as_ref()],
        bump
    )]
    pub user_stake: Account<'info, UserStakeAccount>,

    #[account(
        init,
        payer = user,
        associated_token::mint = mint,
        associated_token::authority = user_stake,
        associated_token::token_program = token_program
    )]
    pub user_stake_token_account: InterfaceAccount<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [STAKE_STATE_SEED.as_bytes()],
        bump
    )]
    pub stake_state: Account<'info, StakeState>,

    pub token_program: Interface<'info, TokenInterface>,
    
    pub associated_token_program: Program<'info, AssociatedToken>,
    
    pub system_program: Program<'info, System>,
}

pub fn stake(ctx: Context<Stake>, amount: u64, lock_period: i64) -> Result<()> {
    let clock = Clock::get()?;
    let user_stake = &mut ctx.accounts.user_stake;
    let stake_state = &mut ctx.accounts.stake_state;

    require!(amount > 0, CustomError::InvalidStakeAmount);
    require!(lock_period > 0, CustomError::InvalidLockPeriod);
    require!(user_stake.stake_amount == 0, CustomError::AlreadyStaked);

    let decimals = ctx.accounts.mint.decimals;
    
    let cpi_accounts = TransferChecked {
        mint: ctx.accounts.mint.to_account_info(),
        from: ctx.accounts.user_token_account.to_account_info(),
        to: ctx.accounts.user_stake_token_account.to_account_info(),
        authority: ctx.accounts.user.to_account_info(),
    };
    let cpi_program = ctx.accounts.token_program.to_account_info();
    let cpi_ctx = CpiContext::new(cpi_program, cpi_accounts);
    
    token_interface::transfer_checked(cpi_ctx, amount, decimals)?;

    user_stake.owner = ctx.accounts.user.key();
    user_stake.stake_amount = amount;
    user_stake.start_time = clock.unix_timestamp;
    user_stake.lock_period = lock_period;
    user_stake.claimed_reward = 0;
    user_stake.last_reward_update_time = clock.unix_timestamp;
    user_stake.bump = ctx.bumps.user_stake;

    stake_state.active_users = stake_state
      .active_users
      .checked_add(1)
      .ok_or(CustomError::NumericalOverflow)?;

    Ok(())
}