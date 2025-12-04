use anchor_lang::prelude::*;
use anchor_lang::solana_program::clock::UnixTimestamp;
use crate::errors::CustomError;
use crate::constants::*;
use crate::state::{ StakeState, UserStakeAccount };

impl UserStakeAccount {
  pub fn calculate_reward(&self, stake_state: &StakeState, current_time: UnixTimestamp) -> Result<(u64, UnixTimestamp)> {
    let lock_end = self
      .start_time
      .checked_add(self.lock_period)
      .ok_or(CustomError::NumericalOverflow)?;

    let effective_now = current_time.min(lock_end);
    let duration = effective_now
      .checked_sub(self.last_reward_update_time)
      .ok_or(CustomError::NumericalOverflow)?;

    if duration <= 0 {
      return Ok((0, effective_now));
    }

    let yearly_reward = self
      .stake_amount
      .checked_mul(stake_state.apr)
      .ok_or(CustomError::NumericalOverflow)?
      .checked_div(100)
      .ok_or(CustomError::NumericalOverflow)?;

    let reward = yearly_reward
      .checked_mul(duration as u64)
      .ok_or(CustomError::NumericalOverflow)?
      .checked_div(SECONDS_IN_YEAR)
      .ok_or(CustomError::NumericalOverflow)?;

    Ok((reward, effective_now))
  }
}