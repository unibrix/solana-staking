use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct StakeState {
    pub apr: u64,
    pub authority: Pubkey,
    pub active_users: u64,
}