import { PublicKey } from "@solana/web3.js";
import type { Cluster } from "@solana/web3.js";

export const CLUSTER = (import.meta.env.VITE_CLUSTER || 'devnet')  as Cluster;
export const MINT = new PublicKey(import.meta.env.VITE_MINT || '');
export const STAKE_STATE_SEED = import.meta.env.VITE_STAKE_STATE_SEED || "stake_state";
export const REWARD_VAULT_SEED = import.meta.env.VITE_REWARD_VAULT_SEED || "reward_vault";
export const USER_STAKE_SEED = import.meta.env.VITE_USER_STAKE_SEED || "user_stake";
export const SECONDS_IN_YEAR = 365 * 24 * 60 * 60;