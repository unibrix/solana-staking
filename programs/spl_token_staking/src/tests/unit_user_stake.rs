#![cfg(test)]
use anchor_lang::prelude::*;
use anchor_lang::solana_program::clock::UnixTimestamp;
use crate::state::{UserStakeAccount, StakeState};
use crate::constants::SECONDS_IN_YEAR;

fn setup_user_and_state() -> (UserStakeAccount, StakeState) {
  let user = UserStakeAccount {
    owner: Pubkey::default(),
    stake_amount: 1_000_000_000,
    start_time: 0,
    lock_period: 10_000,
    claimed_reward: 0,
    last_reward_update_time: 0,
    bump: 0,
  };

  let stake_state = StakeState {
    authority: Pubkey::default(),
    apr: 10,
    active_users: 0
  };
  (user, stake_state)
}

#[test]
fn test_reward_within_lock_period() {
  let (user, stake_state) = setup_user_and_state();
  let current_time: UnixTimestamp = 5_000;

  let (reward, effective_now) = user.calculate_reward(&stake_state, current_time).unwrap();
  assert_eq!(effective_now, 5_000);

  let expected = (1_000_000_000 * 10 / 100) * 5_000 / SECONDS_IN_YEAR;
  assert_eq!(reward, expected);
}

#[test]
fn test_reward_after_lock_end() {
  let (user, stake_state) = setup_user_and_state();
  let current_time: UnixTimestamp = 20_000;

  let (reward, effective_now) = user.calculate_reward(&stake_state, current_time).unwrap();
  assert_eq!(effective_now, 10_000);

  let expected = (1_000_000_000 * 10 / 100) * 10_000 / SECONDS_IN_YEAR;
  assert_eq!(reward, expected);
}

#[test]
fn test_zero_duration() {
  let (mut user, stake_state) = setup_user_and_state();
  user.last_reward_update_time = 5_000;
  let current_time: UnixTimestamp = 5_000;

  let (reward, effective_now) = user.calculate_reward(&stake_state, current_time).unwrap();

  assert_eq!(reward, 0);
  assert_eq!(effective_now, current_time);
}

#[test]
fn test_negative_duration() {
  let (mut user, stake_state) = setup_user_and_state();
  user.last_reward_update_time = 5_000;
  let current_time: UnixTimestamp = 4_000;

  let (reward, effective_now) = user.calculate_reward(&stake_state, current_time).unwrap();

  assert_eq!(reward, 0);
  assert_eq!(effective_now, 4_000);
}

#[test]
fn test_no_stake_amount() {
  let (mut user, stake_state) = setup_user_and_state();
  user.stake_amount = 0;

  let (reward, _) = user.calculate_reward(&stake_state, 5_000).unwrap();
  assert_eq!(reward, 0);
}

#[test]
fn test_numerical_overflow_error() {
  let user = UserStakeAccount {
    owner: Pubkey::default(),
    stake_amount: u64::MAX,
    start_time: i64::MAX - 10,
    lock_period: 100,
    claimed_reward: 0,
    last_reward_update_time: 0,
    bump: 0,
  };
  let stake_state = StakeState {
    apr: u64::MAX,
    authority: Pubkey::default(),
    active_users: 0,
  };

  let result = user.calculate_reward(&stake_state, i64::MAX);

  assert!(result.is_err(), "Expected error due to numerical overflow");
  if let Err(e) = result {
    let s = format!("{}", e);
    assert!(s.contains("NumericalOverflow"), "Expected NumericalOverflow, got: {}", s);
  }
}
