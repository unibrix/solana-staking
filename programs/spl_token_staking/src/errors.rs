use anchor_lang::prelude::*;

#[error_code]
pub enum CustomError {
    #[msg("No reward to claim")]
    NoReward,

    #[msg("Overflow occurred during calculation")]
    NumericalOverflow,

    #[msg("User has already staked tokens")]
    AlreadyStaked,

    #[msg("Lock period has not ended yet")]
    LockPeriodNotEnded,

    #[msg("Apr must be greater than zero")]
    InvalidApr,

    #[msg("Cannot close stake state while users still have active stakes")]
    ActiveUsersExist,

    #[msg("Stake amount must be greater than 0")]
    InvalidStakeAmount,

    #[msg("Lock period must be greater than 0")]
    InvalidLockPeriod,
}