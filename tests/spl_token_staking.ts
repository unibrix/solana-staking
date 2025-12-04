import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import idl from "../target/idl/spl_token_staking.json" with { type: "json" };
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import * as dotenv from "dotenv";
import fs from "fs";
import BN from "bn.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountInstruction, createTransferInstruction, getAccount,
  getAssociatedTokenAddress, getMint,
  TOKEN_2022_PROGRAM_ID,
} from "@solana/spl-token";
import assert from "node:assert";
import { expect } from "chai";

describe("spl_token_staking", () => {
  let provider: anchor.AnchorProvider;
  let program: Program;
  let connection: Connection;
  let signerKeypair: Keypair;
  let stakeStatePda: PublicKey;
  let userKeypair: Keypair;
  let userStakePda: PublicKey;
  let userStakeTokenAccount: PublicKey;
  let userTokenAccount: PublicKey;
  let rewardVaultPda: PublicKey;
  let rewardVaultTokenAccount: PublicKey;
  let mint: PublicKey;
  let tokenDecimals: number;

  before(async () => {
    dotenv.config();
    provider = anchor.AnchorProvider.env();
    anchor.setProvider(provider);
    program = new Program(idl, provider);
    connection = provider.connection;
    const secretKey = JSON.parse(fs.readFileSync(process.env.ANCHOR_WALLET!, "utf8"));
    signerKeypair = Keypair.fromSecretKey(new Uint8Array(secretKey));

    if (!process.env.MINT_ADDRESS) {
      throw new Error("Missing MINT_ADDRESS in .env");
    }

    mint = new PublicKey(process.env.MINT_ADDRESS!);
    tokenDecimals = (await getMint(connection, mint, "confirmed", TOKEN_2022_PROGRAM_ID)).decimals;

    userKeypair = Keypair.generate();
    await fundTestWalletWithSol(userKeypair, 0.2);

    const [userStake] = PublicKey.findProgramAddressSync(
        [Buffer.from("user_stake"), userKeypair.publicKey.toBuffer()],
        program.programId
    );
    userStakePda = userStake;

    const [stakeState] = PublicKey.findProgramAddressSync(
        [Buffer.from("stake_state")],
        program.programId
    );
    stakeStatePda = stakeState;

    const [rewardVault] = PublicKey.findProgramAddressSync(
        [Buffer.from("reward_vault")],
        program.programId
    );
    rewardVaultPda = rewardVault;

    rewardVaultTokenAccount = await getAssociatedTokenAddress(
        mint,
        rewardVaultPda,
        true,
        TOKEN_2022_PROGRAM_ID
    );

    userTokenAccount = await getAssociatedTokenAddress(
        mint,
        userKeypair.publicKey,
        false,
        TOKEN_2022_PROGRAM_ID
    );

    userStakeTokenAccount = await getAssociatedTokenAddress(
        mint,
        userStake,
        true,
        TOKEN_2022_PROGRAM_ID
    );

    await checkRewardVaultAndBalance();
    await createAndFundUserATA();
  });

  const checkRewardVaultAndBalance = async () => {
    const rewardVaultAccountInfo = await connection.getAccountInfo(rewardVaultTokenAccount);
    if (!rewardVaultAccountInfo) {
      throw new Error("Reward Vault ATA not found. Run `yarn fund-reward-vault` to initialise and fund Reward Vault PDA ATA.");
    }

    try {
      const rewardVaultTokenInfo = await getAccount(
          connection,
          rewardVaultTokenAccount,
          "confirmed",
          TOKEN_2022_PROGRAM_ID
      );
      const vaultBalance = Number(rewardVaultTokenInfo.amount) / 10 ** tokenDecimals;

      if (vaultBalance < 1) {
        console.warn("Run script from package.json to fund Reward Vault");
      } else {
        console.log(`Reward Vault balance: ${vaultBalance}`);
      }
    } catch (err) {
      console.error("Error when receiving Reward Vault ATA balance: ", err);
    }
  };

  const fundTestWalletWithSol = async (to: Keypair, amountSol: number = 1) => {
    const lamports = amountSol * LAMPORTS_PER_SOL;

    const fromBalance = await connection.getBalance(signerKeypair.publicKey);
    if (fromBalance < lamports) {
      throw new Error(
        `Insufficient SOL in ${signerKeypair.publicKey.toBase58()}`
      );
    }

    const transferIx = SystemProgram.transfer({
      fromPubkey: signerKeypair.publicKey,
      toPubkey: to.publicKey,
      lamports,
    });

    const tx = new Transaction().add(transferIx);
    await provider.sendAndConfirm(tx, [signerKeypair]);

    console.log(`Funded ${to.publicKey.toBase58()} with ${amountSol} SOL`);
  };

  const createAndFundUserATA = async () => {
    const userTokenAccountInfo = await connection.getAccountInfo(userTokenAccount);

    if (!userTokenAccountInfo) {
      console.log("Creating user ATA...");
      const createUserAtaIx = createAssociatedTokenAccountInstruction(
          userKeypair.publicKey,
          userTokenAccount,
          userKeypair.publicKey,
          mint,
          TOKEN_2022_PROGRAM_ID
      );
      const tx = new Transaction().add(createUserAtaIx);
      await provider.sendAndConfirm(tx, [userKeypair]);
      console.log("Created user associated token account:", userTokenAccount.toBase58());
    }

    const signerTokenAccount = await getAssociatedTokenAddress(
        mint,
        signerKeypair.publicKey,
        false,
        TOKEN_2022_PROGRAM_ID
    );

    const amountToSend = BigInt(10 ** tokenDecimals); // 1 token
    const transfer = createTransferInstruction(
        signerTokenAccount,
        userTokenAccount,
        signerKeypair.publicKey,
        amountToSend,
        [],
        TOKEN_2022_PROGRAM_ID
    );
    const transferTx = new Transaction().add(transfer);
    await provider.sendAndConfirm(transferTx);

    console.log("Funded user token account with 1 token for staking test purpose");
  }

  const getTokenBalanceValue = async (tokenAccount: PublicKey): Promise<string> => {
    const account = await getAccount(connection, tokenAccount, "confirmed", TOKEN_2022_PROGRAM_ID);
    return (Number(account.amount) / 10 ** tokenDecimals).toFixed(tokenDecimals);
  };

  it("Initializes the staking", async () => {
    const accountInfo = await provider.connection.getAccountInfo(stakeStatePda);
    if (accountInfo !== null) {
      console.log("Stake state pda already exists, initialization skipped.");
      return;
    }

    const tx = await program.methods
        .initializeStakeState(new BN(10))
        .accounts({
          stakeState: stakeStatePda,
          authority: signerKeypair.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .signers([signerKeypair])
        .rpc();

    const afterAccountInfo = await provider.connection.getAccountInfo(stakeStatePda);
    expect(afterAccountInfo).to.not.be.null;
    console.log(`Initialized Staking: https://explorer.solana.com/tx/${tx}?cluster=devnet`);
    console.log(`Staking State Pda address: https://explorer.solana.com/address/${stakeStatePda}?cluster=devnet`);
  });

  it("Fails to stake with zero amount", async () => {
    const beforeBalance = Number(await getTokenBalanceValue(userTokenAccount));
    const amountInSmallestUnits = new BN(0);
    const lockPeriod = new BN(60);

    try {
      await program.methods
        .stake(amountInSmallestUnits, lockPeriod)
        .accounts({
          user: userKeypair.publicKey,
          mint,
          userTokenAccount,
          userStake: userStakePda,
          userStakeTokenAccount,
          stakeState: stakeStatePda,
          tokenProgram: TOKEN_2022_PROGRAM_ID,
          associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([userKeypair])
        .rpc();

      assert.fail("Expected error, but stake succeeded with zero amount");
    } catch (err) {
      const errMsg = err?.error?.errorMessage || err?.toString();
      console.log("Caught error:", errMsg);
      expect(errMsg).to.include("Stake amount must be greater than 0");
    }

    const afterBalance = Number(await getTokenBalanceValue(userTokenAccount));
    expect(afterBalance).to.equal(beforeBalance);
  });

  it("Fails to stake with zero lock period", async () => {
    const beforeBalance = Number(await getTokenBalanceValue(userTokenAccount));
    const amount = 1;
    const amountInSmallestUnits = new BN(amount * 10 ** tokenDecimals);
    const lockPeriod = new BN(0);

    try {
      await program.methods
        .stake(amountInSmallestUnits, lockPeriod)
        .accounts({
          user: userKeypair.publicKey,
          mint,
          userTokenAccount,
          userStake: userStakePda,
          userStakeTokenAccount,
          stakeState: stakeStatePda,
          tokenProgram: TOKEN_2022_PROGRAM_ID,
          associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([userKeypair])
        .rpc();

      assert.fail("Expected error, but stake succeeded with zero lock period");
    } catch (err) {
      const errMsg = err?.error?.errorMessage || err?.toString();
      console.log("Caught error:", errMsg);
      expect(errMsg).to.include("Lock period must be greater than 0");
    }

    const afterBalance = Number(await getTokenBalanceValue(userTokenAccount));
    expect(afterBalance).to.equal(beforeBalance);
  });

  it("Successfully stakes tokens", async () => {
    const amount = 1;
    const amountInSmallestUnits = new BN(amount * 10 ** tokenDecimals);
    const lockPeriodInSeconds = new BN(60);
    const beforeUserBalance = Number(await getTokenBalanceValue(userTokenAccount));
    const beforeUserStakeBalance = 0;

    const tx = await program.methods
        .stake(amountInSmallestUnits, lockPeriodInSeconds)
        .accounts({
          user: userKeypair.publicKey,
          mint,
          userTokenAccount,
          userStake: userStakePda,
          userStakeTokenAccount,
          stakeState: stakeStatePda,
          tokenProgram: TOKEN_2022_PROGRAM_ID,
          associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([userKeypair])
        .rpc();

    console.log(`Staked: https://explorer.solana.com/tx/${tx}?cluster=devnet`);

    const afterUserStakeBalance = Number(await getTokenBalanceValue(userStakeTokenAccount));
    console.log(`User Stake Token Balance After Stake: ${afterUserStakeBalance} tokens`);

    const afterUserBalance = Number(await getTokenBalanceValue(userTokenAccount));
    console.log(`User Wallet Balance After Stake: ${afterUserBalance} tokens`);

    expect(afterUserBalance).to.be.lessThan(beforeUserBalance);
    expect(afterUserStakeBalance).to.be.greaterThan(beforeUserStakeBalance);
  });

  it("Fails to stake again if already staked", async () => {
    const beforeBalance = Number(await getTokenBalanceValue(userTokenAccount));
    const beforeUserStakeBalance = Number(await getTokenBalanceValue(userStakeTokenAccount));
    const amount = 1;
    const amountInSmallestUnits = new BN(amount * 10 ** tokenDecimals);
    const lockPeriodInSeconds = new BN(10);

    try {
      await program.methods
          .stake(amountInSmallestUnits, lockPeriodInSeconds)
          .accounts({
            user: userKeypair.publicKey,
            mint,
            userTokenAccount,
            userStake: userStakePda,
            userStakeTokenAccount,
            stakeState: stakeStatePda,
            tokenProgram: TOKEN_2022_PROGRAM_ID,
            associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
            systemProgram: SystemProgram.programId,
          })
          .signers([userKeypair])
          .rpc();

      assert.fail("Expected error, but second stake has succeeded");
    } catch (err) {
      const errMsg = err?.error?.errorMessage || err?.toString();
      console.log("Caught error on second stake:", errMsg);
      expect(errMsg).to.include("Transaction simulation failed") ||
      expect(errMsg).to.include("User has already staked tokens");
    }

    const afterUserStakeBalance = Number(await getTokenBalanceValue(userStakeTokenAccount));
    expect(afterUserStakeBalance).to.equal(beforeUserStakeBalance);

    const afterBalance = Number(await getTokenBalanceValue(userTokenAccount));
    expect(afterBalance).to.equal(beforeBalance);
  });

  it("Claims reward tokens", async () => {
    const beforeBalance = Number(await getTokenBalanceValue(userTokenAccount));

    await new Promise((res) => setTimeout(res, 5000));
    const tx = await program.methods
        .claimReward()
        .accounts({
          user: userKeypair.publicKey,
          mint,
          userTokenAccount: userTokenAccount,
          userStake: userStakePda,
          stakeState: stakeStatePda,
          rewardVault: rewardVaultPda,
          rewardVaultTokenAccount,
          tokenProgram: TOKEN_2022_PROGRAM_ID,
        })
        .signers([userKeypair])
        .rpc();

    console.log(`Claimed reward: https://explorer.solana.com/tx/${tx}?cluster=devnet`);
    const afterBalance = Number(await getTokenBalanceValue(userTokenAccount));
    expect(afterBalance).to.be.greaterThan(beforeBalance);
    console.log(`Reward claimed successfully. User Wallet Balance: before=${beforeBalance}, after=${afterBalance}`);
  });

  it("Fails to unstake tokens before lock period ends", async () => {
    const beforeBalance = Number(await getTokenBalanceValue(userTokenAccount));
    const beforeUserStakeBalance = Number(await getTokenBalanceValue(userStakeTokenAccount));

    try {
      await program.methods
          .unstake()
          .accounts({
            user: userKeypair.publicKey,
            mint,
            userTokenAccount,
            userStake: userStakePda,
            userStakeTokenAccount,
            stakeState: stakeStatePda,
            rewardVault: rewardVaultPda,
            rewardVaultTokenAccount,
            tokenProgram: TOKEN_2022_PROGRAM_ID,
          })
          .signers([userKeypair])
          .rpc();

      assert.fail("Unstake should have failed due to lock period not ended");
    } catch (err) {
      const errMsg = err?.error?.errorMessage || err?.toString();
      console.log("Caught error:", err.message);
      expect(errMsg).to.include("Lock period has not ended yet");
    }
    const afterUserStakeBalance = Number(await getTokenBalanceValue(userStakeTokenAccount));
    console.log(`User Stake Token Balance (should still have stake): ${afterUserStakeBalance} tokens`);
    expect(afterUserStakeBalance).to.equal(beforeUserStakeBalance);

    const afterBalance = Number(await getTokenBalanceValue(userTokenAccount));
    console.log(`User Wallet Balance (should not increase): ${afterBalance} tokens`);
    expect(afterBalance).to.equal(beforeBalance);
  });

  it("Fails to close staking state while active users exist", async () => {
    try {
      await program.methods
        .closeStakeState()
        .accounts({
          stakeState: stakeStatePda,
          authority: signerKeypair.publicKey,
        })
        .signers([signerKeypair])
        .rpc();

      assert.fail("Expected error, but staking state was closed with active users");
    } catch (err) {
      const errMsg = err?.error?.errorMessage || err?.toString();
      console.log("Caught error:", errMsg);
      expect(errMsg).to.include("Cannot close stake state while users still have active stakes");
    }

    const stakeStateInfo = await connection.getAccountInfo(stakeStatePda);
    expect(stakeStateInfo).to.not.be.null;
    console.log("Stake state still exists — correct behavior.");
  });

  it("Unstakes tokens after lock period ends", async () => {
    const beforeBalance = Number(await getTokenBalanceValue(userTokenAccount));

    await new Promise((res) => setTimeout(res, 60000));
    const tx = await program.methods
        .unstake()
        .accounts({
          user: userKeypair.publicKey,
          mint,
          userTokenAccount,
          userStake: userStakePda,
          userStakeTokenAccount,
          stakeState: stakeStatePda,
          rewardVault: rewardVaultPda,
          rewardVaultTokenAccount,
          tokenProgram: TOKEN_2022_PROGRAM_ID,
        })
        .signers([userKeypair])
        .rpc();

    console.log(`Unstaked: https://explorer.solana.com/tx/${tx}?cluster=devnet`);

    const stakeAtaInfo = await connection.getAccountInfo(userStakeTokenAccount);
    expect(stakeAtaInfo).to.be.null;

    const stakeAccountInfo = await provider.connection.getAccountInfo(userStakePda);
    expect(stakeAccountInfo).to.be.null;

    const afterBalance = Number(await getTokenBalanceValue(userTokenAccount));
    console.log(`User Wallet Balance After Unstake: ${afterBalance} tokens`);
    expect(afterBalance).to.be.greaterThan(beforeBalance);
  });

  it("Closes the staking state", async () => {
    const accountInfo = await provider.connection.getAccountInfo(stakeStatePda);
    if (accountInfo === null) {
      console.log("Staking state account does not exist. Nothing to close.");
      return;
    }

    const tx = await program.methods
        .closeStakeState()
        .accounts({
          stakeState: stakeStatePda,
          authority: signerKeypair.publicKey,
        })
        .signers([signerKeypair])
        .rpc();

    const closedAccInfo = await provider.connection.getAccountInfo(stakeStatePda);
    expect(closedAccInfo).to.be.null;
    console.log(`Closed Staking State Pda: https://explorer.solana.com/tx/${tx}?cluster=devnet`);
  });
});
