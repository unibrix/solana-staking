import splTokenStakingIdl from './idl/spl_token_staking.json' with { type: "json" };
import { connection } from "./connection";
import { AnchorProvider, Program } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import {
    CLUSTER,
    MINT,
    REWARD_VAULT_SEED,
    STAKE_STATE_SEED,
    USER_STAKE_SEED,
} from "./constants";
import { createUmi } from '@metaplex-foundation/umi-bundle-defaults'
import { mplTokenMetadata } from "@metaplex-foundation/mpl-token-metadata";
import { walletAdapterIdentity } from '@metaplex-foundation/umi-signer-wallet-adapters';
import type { Wallet } from "@coral-xyz/anchor";
import { getMint, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";

export const getProvider = (wallet: Wallet) => {
    return new AnchorProvider(connection, wallet, {});
};

export const getSplTokenStakingProgram = (wallet: Wallet) => {
    const provider = getProvider(wallet);
    return new Program(splTokenStakingIdl, provider);
};

export const getUmi = (wallet: Wallet) => {
    const umi = createUmi(`https://api.${CLUSTER}.solana.com`).use(mplTokenMetadata());
    umi.use(walletAdapterIdentity(wallet))
    return umi;
}

export const getStakeStatePDA = (programId: PublicKey): [PublicKey, number] => {
    return PublicKey.findProgramAddressSync(
        [Buffer.from(STAKE_STATE_SEED)],
        programId
    );
};

export const getRewardVaultPDA = (programId: PublicKey): [PublicKey, number] => {
    return PublicKey.findProgramAddressSync(
        [Buffer.from(REWARD_VAULT_SEED)],
        programId
    );
};

export const getUserStakePDA = (programId: PublicKey, user: PublicKey): [PublicKey, number] => {
    return PublicKey.findProgramAddressSync(
        [Buffer.from(USER_STAKE_SEED), user.toBuffer()],
        programId
    );
};

export const getMintDecimals = async (): Promise<number> => {
    const mintInfo = await getMint(connection, MINT, "finalized", TOKEN_2022_PROGRAM_ID);
    return mintInfo.decimals;
};