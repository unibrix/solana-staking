use anchor_lang::prelude::*;
use anchor_spl::token_interface::{
    TokenAccount, Mint, TokenInterface, TransferChecked, CloseAccount, close_account, self
};
use crate::errors::CustomError;
use crate::state::{StakeState, UserStakeAccount};
use crate::constants::*;

#[derive(Accounts)]
pub struct Unstake<'info> {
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
        mut,
        close = user,
        seeds = [USER_STAKE_SEED.as_bytes(), user.key().as_ref()],
        bump
    )]
    pub user_stake: Account<'info, UserStakeAccount>,

    #[account(
        mut,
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

    /// CHECK: This PDA owns the reward vault
    #[account(
        mut,
        seeds = [REWARD_VAULT_SEED.as_bytes()],
        bump
    )]
    pub reward_vault: AccountInfo<'info>,

    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = reward_vault,
        associated_token::token_program = token_program
    )]
    pub reward_vault_token_account: InterfaceAccount<'info, TokenAccount>,

    pub token_program: Interface<'info, TokenInterface>,
}

pub fn unstake(ctx: Context<Unstake>) -> Result<()> {
    let clock = Clock::get()?;
    let now = clock.unix_timestamp;
    let user_stake = &mut ctx.accounts.user_stake;
    let stake_state = &mut ctx.accounts.stake_state;
    let lock_end_time = user_stake.start_time
      .checked_add(user_stake.lock_period)
      .ok_or(CustomError::NumericalOverflow)?;

    require!(
        now >= lock_end_time,
        CustomError::LockPeriodNotEnded
    );

    let (reward, _) = user_stake.calculate_reward(stake_state, lock_end_time)?;
    
    if reward > 0 {
        let signer_seeds: &[&[&[u8]]] = &[&[REWARD_VAULT_SEED.as_bytes(), &[ctx.bumps.reward_vault]]];

        let cpi_ctx = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            TransferChecked {
                mint: ctx.accounts.mint.to_account_info(),
                from: ctx.accounts.reward_vault_token_account.to_account_info(),
                to: ctx.accounts.user_token_account.to_account_info(),
                authority: ctx.accounts.reward_vault.to_account_info(),
            },
        ).with_signer(signer_seeds);

        token_interface::transfer_checked(cpi_ctx, reward, ctx.accounts.mint.decimals)?;
    }
    
    let signer_seeds: &[&[&[u8]]] = &[&[
        USER_STAKE_SEED.as_bytes(),
        ctx.accounts.user.key.as_ref(),
        &[ctx.bumps.user_stake],
    ]];

    let cpi_accounts = TransferChecked {
        mint: ctx.accounts.mint.to_account_info(),
        from: ctx.accounts.user_stake_token_account.to_account_info(),
        to: ctx.accounts.user_token_account.to_account_info(),
        authority: user_stake.to_account_info(),
    };
    let cpi_program = ctx.accounts.token_program.to_account_info();
    let cpi_ctx = CpiContext::new(cpi_program, cpi_accounts).with_signer(signer_seeds);

    token_interface::transfer_checked(cpi_ctx, user_stake.stake_amount, ctx.accounts.mint.decimals)?;

    let close_cpi = CpiContext::new(
        ctx.accounts.token_program.to_account_info(),
        CloseAccount {
            account: ctx.accounts.user_stake_token_account.to_account_info(),
            destination: ctx.accounts.user.to_account_info(),
            authority: user_stake.to_account_info(),
        },
    ).with_signer(signer_seeds);

    close_account(close_cpi)?;

    stake_state.active_users = stake_state
      .active_users
      .checked_sub(1)
      .ok_or(CustomError::NumericalOverflow)?;

    Ok(())
}