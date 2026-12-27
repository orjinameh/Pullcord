'use client';

import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Keypair,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
} from '@stellar/stellar-sdk';
import {
  bytesToHex,
  explorerTxUrl,
  formatTokenAmount,
  generateHotKeypair,
  parseTokenAmount,
  signHotAction,
  signRescueAction,
} from '@/lib/pullcord/crypto';
import type {
  DigestParams,
  HotKeypair,
  RelayArg,
  RescueKeypair,
  TxProof,
} from '@/lib/pullcord/types';
import type { PullCordClient } from '@/lib/pullcord';
import { signWalletTransaction, type ConnectedWallet } from '@/lib/wallet';
import { saveDeviceKey, type SavedVaultMeta } from '@/lib/device-keys';
import { planUnfreeze } from '@/lib/unfreeze-plan';
import { solvePowChallenge } from '@/lib/pow-client';

export const DEFAULT_RPC_URL =
  process.env.NEXT_PUBLIC_RPC_URL ?? 'https://soroban-testnet.stellar.org';
export const DEFAULT_NETWORK_PASSPHRASE =
  process.env.NEXT_PUBLIC_NETWORK_PASSPHRASE ?? 'Test SDF Network ; September 2015';
export const DEFAULT_EXPLORER_URL = 'https://stellar.expert/explorer/testnet';

export interface CreateVaultResponse {
  ok: true;
  sessionId: string;
  vaultId: string;
  tokenId: string;
  relayToken: string;
  rescueFingerprint: string;
  txHashes: { deploy: string | null; init: string | null };
  explorerUrls: { vault: string; deploy: string | null; init: string | null };
  config: {
    fastCap: string;
    dailyCap: string;
    delaySecs: number;
    fastCapRaw: string;
    dailyCapRaw: string;
    allowlist: string[];
  };
  createdAt: string;
}

export async function createUserVault(input: {
  ownerAddress: string;
  hotPublicKey: string;
  rescuePublicKey: string;
  fastCap: string;
  dailyCap: string;
  delaySecs: number;
  allowlist: string[];
  onStatus?: (message: string) => void;
}): Promise<CreateVaultResponse> {
  const { onStatus, ...payload } = input;
  onStatus?.('Securing request…');
  const pow = await solvePowChallenge();
  onStatus?.('Creating your vault on Testnet…');
  const res = await fetch('/api/vault/create', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...payload, pow }),
  });
  const data = (await res.json()) as Partial<CreateVaultResponse> & {
    ok?: boolean;
    message?: string;
    errorMessage?: string;
  };
  if (!res.ok || !data.ok || !data.vaultId || !data.relayToken) {
    throw new Error(data.message || data.errorMessage || 'Could not create your vault right now.');
  }
  return data as CreateVaultResponse;
}

export type TestnetAccountStatus = 'funded' | 'unfunded' | 'unknown';

export type FriendbotFundingResult =
  | {
      ok: true;
      alreadyFunded: boolean;
      txHash: string | null;
      explorerUrl: string | null;
      message: string;
    }
  | {
      ok: false;
      txHash?: string | null;
      explorerUrl?: string | null;
      message: string;
    };

export function isAccountNotFoundError(err: unknown): boolean {
  if (!err) return false;
  const text =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'object' && 'message' in err
        ? String((err as { message?: unknown }).message)
        : String(err);
  return /account not found|not found:\s*g[a-z2-7]{55}|notfound/i.test(text);
}

export async function checkTestnetAccountExists(address: string): Promise<TestnetAccountStatus> {
  if (!/^G[A-Z2-7]{55}$/.test(address)) return 'unknown';
  try {
    const server = new rpc.Server(DEFAULT_RPC_URL, {
      allowHttp: DEFAULT_RPC_URL.startsWith('http://'),
    });
    await server.getAccount(address);
    return 'funded';
  } catch (err) {
    if (isAccountNotFoundError(err)) return 'unfunded';
    return 'unknown';
  }
}

export async function fundAccountWithFriendbot(address: string): Promise<FriendbotFundingResult> {
  try {
    const res = await fetch('/api/faucet/friendbot', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address }),
    });
    const data = (await res.json()) as Partial<{
      ok: boolean;
      alreadyFunded: boolean;
      txHash: string | null;
      explorerUrl: string | null;
      message: string;
    }>;
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        txHash: data.txHash ?? null,
        explorerUrl: data.explorerUrl ?? null,
        message: data.message || `Friendbot request failed (HTTP ${res.status}).`,
      };
    }
    return {
      ok: true,
      alreadyFunded: Boolean(data.alreadyFunded),
      txHash: data.txHash ?? null,
      explorerUrl: data.explorerUrl ?? null,
      message: data.message || 'Funded with test XLM on Stellar Testnet.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Could not reach Friendbot right now.',
    };
  }
}

export async function buildAndSubmitDeposit(params: {
  wallet: ConnectedWallet;
  tokenId: string;
  vaultId: string;
  amount: string;
}): Promise<TxProof> {
  const raw = parseTokenAmount(params.amount, 7);
  if (raw <= BigInt(0)) {
    throw new Error('Enter an amount greater than 0.');
  }

  const server = new rpc.Server(DEFAULT_RPC_URL, {
    allowHttp: DEFAULT_RPC_URL.startsWith('http://'),
  });
  const account = await server.getAccount(params.wallet.address);
  const token = new Contract(params.tokenId);
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: DEFAULT_NETWORK_PASSPHRASE,
  })
    .addOperation(
      token.call(
        'transfer',
        new Address(params.wallet.address).toScVal(),
        new Address(params.vaultId).toScVal(),
        nativeToScVal(raw, { type: 'i128' }),
      ),
    )
    .setTimeout(120)
    .build();

  const prepared = await server.prepareTransaction(tx);
  const signedXdr = await signWalletTransaction(
    params.wallet.kind,
    prepared.toXDR(),
    params.wallet.address,
  );
  const signedTx = TransactionBuilder.fromXDR(signedXdr, DEFAULT_NETWORK_PASSPHRASE);
  const sent = await server.sendTransaction(signedTx);

  if (sent.status === 'ERROR') {
    return {
      ok: false,
      txHash: sent.hash,
      status: 'ERROR',
      errorCode: 'DepositRejected',
      errorMessage: 'The deposit transaction was rejected by Testnet.',
    };
  }

  const started = Date.now();
  while (Date.now() - started < 55_000) {
    const result = await server.getTransaction(sent.hash);
    if (result.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) {
      if (result.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        return {
          ok: true,
          txHash: sent.hash,
          ledger: result.ledger,
          explorerUrl: explorerTxUrl(DEFAULT_EXPLORER_URL, sent.hash),
          status: 'SUCCESS',
        };
      }
      return {
        ok: false,
        txHash: sent.hash,
        ledger: result.ledger,
        explorerUrl: explorerTxUrl(DEFAULT_EXPLORER_URL, sent.hash),
        status: 'FAILED',
        errorCode: 'DepositFailed',
        errorMessage: 'The deposit transaction did not succeed on Testnet.',
      };
    }
    await new Promise((r) => setTimeout(r, 1000));
  }

  return {
    ok: false,
    txHash: sent.hash,
    explorerUrl: explorerTxUrl(DEFAULT_EXPLORER_URL, sent.hash),
    status: 'PENDING_TIMEOUT',
    errorCode: 'DepositTimeout',
    errorMessage: 'Deposit submitted, still waiting for confirmation on Testnet.',
  };
}

function relayArgAddress(value: string): RelayArg {
  return { type: 'address', value };
}

function relayArgI128(value: string | bigint): RelayArg {
  return { type: 'i128', value: value.toString() };
}

function relayArgU64(value: number | bigint): RelayArg {
  return { type: 'u64', value: value.toString() };
}

function relayArgBytesN(size: number, bytes: Uint8Array): RelayArg {
  return { type: 'bytesN', size, value: bytesToHex(bytes) };
}

/**
 * Asks the vault contract whether an address is on its allowlist (read-only, nothing is signed).
 * If the read fails the answer is false, so the transfer takes the safer holding lane.
 */
export async function isAllowlisted(vaultId: string, address: string): Promise<boolean> {
  return (await readAllowlisted(vaultId, address)) === true;
}

/** Like `isAllowlisted`, but returns null when the chain could not be read. */
export async function readAllowlisted(vaultId: string, address: string): Promise<boolean | null> {
  try {
    const server = new rpc.Server(DEFAULT_RPC_URL);
    const tx = new TransactionBuilder(new Account(Keypair.random().publicKey(), '0'), {
      fee: BASE_FEE,
      networkPassphrase: DEFAULT_NETWORK_PASSPHRASE,
    })
      .addOperation(new Contract(vaultId).call('is_allowed', new Address(address).toScVal()))
      .setTimeout(30)
      .build();
    const sim = await server.simulateTransaction(tx);
    if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) return null;
    return scValToNative(sim.result.retval) === true;
  } catch {
    return null;
  }
}

export async function sendFromVault(params: {
  client: PullCordClient;
  vault: SavedVaultMeta;
  hotKeypair: HotKeypair;
  to: string;
  amount: string;
}): Promise<TxProof & { lane: 'fast' | 'hold'; pendingId?: number; amountFormatted: string }> {
  const raw = parseTokenAmount(params.amount, 7);
  if (raw <= BigInt(0)) {
    throw new Error('Enter an amount greater than 0.');
  }

  const live = await params.client.getLiveState(params.vault.vaultId, [params.vault.vaultId]);
  if (live.status.frozen) {
    throw new Error('This vault is frozen and cannot send transfers.');
  }
  const balanceRaw = BigInt(live.balances[params.vault.vaultId] ?? '0');
  if (raw > balanceRaw) {
    throw new Error(`Insufficient vault balance (${formatTokenAmount(balanceRaw, 7)} tUSDC available).`);
  }

  const fastCapRaw = BigInt(live.status.fastCap);
  const dailyCapRaw = BigInt(live.status.dailyCap);
  const nowBucket = Math.floor(live.ledgerTimestamp / 86_400);
  const dailySpentRaw =
    live.status.dailyBucket === nowBucket ? BigInt(live.status.dailySpent) : BigInt(0);
  // Same rule as the contract: within the fast cap or allowlisted, and always within the daily cap.
  const useFastLane =
    dailySpentRaw + raw <= dailyCapRaw &&
    (raw <= fastCapRaw || (await isAllowlisted(params.vault.vaultId, params.to)));

  const fn = useFastLane ? 'spend_fast' : 'queue_transfer';
  const digestParams: DigestParams = {
    action: useFastLane ? 'SPEND_FAST' : 'QUEUE_TX',
    networkPassphrase: DEFAULT_NETWORK_PASSPHRASE,
    contractId: params.vault.vaultId,
    token: params.vault.tokenId,
    to: params.to,
    amount: raw.toString(),
    nonce: live.status.hotNonce,
  };
  const sig = signHotAction(digestParams, params.hotKeypair);

  const res = await fetch('/api/relay/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      sessionToken: params.vault.relayToken,
      contractId: params.vault.vaultId,
      fn,
      args: [
        relayArgAddress(params.vault.tokenId),
        relayArgAddress(params.to),
        relayArgI128(raw),
        relayArgU64(live.status.hotNonce),
        relayArgBytesN(64, sig),
      ],
    }),
  });
  const proof = (await res.json()) as TxProof & { message?: string };
  if (!res.ok || !proof.ok) {
    throw new Error(proof.message || proof.errorMessage || proof.errorCode || 'Transfer failed.');
  }

  return {
    ...proof,
    lane: useFastLane ? 'fast' : 'hold',
    pendingId: !useFastLane && proof.result !== undefined ? Number(proof.result) : undefined,
    amountFormatted: formatTokenAmount(raw, 7),
  };
}

/** Completes a queued transfer whose delay has passed. The contract accepts this from anyone. */
export async function settleTransfer(vault: SavedVaultMeta, pendingId: number): Promise<TxProof> {
  const res = await fetch('/api/relay/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      sessionToken: vault.relayToken,
      contractId: vault.vaultId,
      fn: 'settle_queued',
      args: [relayArgU64(pendingId)],
    }),
  });
  const proof = (await res.json()) as TxProof & { message?: string };
  if (!res.ok || !proof.ok) {
    throw new Error(proof.message || proof.errorMessage || proof.errorCode || 'Could not complete the transfer.');
  }
  return proof;
}

export async function pullVaultCord(params: {
  client: PullCordClient;
  vault: SavedVaultMeta;
  rescueKeypair: RescueKeypair;
  safeRecipient: string;
  cancelId: number | null;
}): Promise<TxProof & { sweptAmountRaw: string; safeRecipient: string }> {
  if (params.safeRecipient === params.vault.vaultId) {
    throw new Error('Safe Haven address must be different from your vault address.');
  }

  const live = await params.client.getLiveState(params.vault.vaultId, [
    params.vault.vaultId,
    params.safeRecipient,
  ]);
  const sweptBefore = live.balances[params.vault.vaultId] ?? '0';
  const nonce = live.status.rescueNonce;

  const digestParams: DigestParams = {
    action: 'PULL_CORD',
    networkPassphrase: DEFAULT_NETWORK_PASSPHRASE,
    contractId: params.vault.vaultId,
    cancelId: params.cancelId,
    token: params.vault.tokenId,
    safeRecipient: params.safeRecipient,
    nonce,
  };
  const sig = signRescueAction(digestParams, params.rescueKeypair);

  const res = await fetch('/api/relay/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      sessionToken: params.vault.relayToken,
      contractId: params.vault.vaultId,
      fn: 'pull_cord',
      args: [
        {
          type: 'option',
          value: params.cancelId !== null ? relayArgU64(params.cancelId) : null,
        },
        relayArgAddress(params.vault.tokenId),
        relayArgAddress(params.safeRecipient),
        relayArgU64(nonce),
        relayArgBytesN(3309, sig),
      ],
    }),
  });
  const proof = (await res.json()) as TxProof & { message?: string };
  if (!res.ok || !proof.ok) {
    throw new Error(proof.message || proof.errorMessage || proof.errorCode || 'Could not pull the cord.');
  }

  return {
    ...proof,
    sweptAmountRaw: sweptBefore,
    safeRecipient: params.safeRecipient,
  };
}

export interface UnfreezeResult {
  txHash?: string;
  ledger?: number | null;
  explorerUrl?: string;
  hotKeypair: HotKeypair;
  cancelled: Array<{ id: number; txHash?: string; ledger?: number | null; explorerUrl?: string }>;
}

/**
 * Unfreezes a vault after the cord was pulled:
 *  1. cancels every queued transfer that is still open (one rescue signature each),
 *  2. creates a new device key and saves it in this browser,
 *  3. rotates the hot key with `unfreeze = true`, signed by the rescue key.
 *
 * Safe to run again if it stops half-way: it re-reads the chain and only does what is left.
 */
export async function unfreezeVault(params: {
  client: PullCordClient;
  vault: SavedVaultMeta;
  rescueKeypair: RescueKeypair;
  leftoverRecipient: string;
  onStatus?: (message: string) => void;
  onCancelled?: (entry: UnfreezeResult['cancelled'][number]) => void;
}): Promise<UnfreezeResult> {
  const { client, vault, rescueKeypair, leftoverRecipient, onStatus, onCancelled } = params;
  const read = () => client.getLiveState(vault.vaultId, [vault.vaultId]);

  onStatus?.('Checking the vault…');
  let live = await read();
  if (!live.status.frozen) throw new Error('This vault is not frozen.');
  const plan = planUnfreeze(live.status.nextPendingId, live.pending);
  if (!plan.ok) throw new Error(plan.reason);

  const cancelled: UnfreezeResult['cancelled'] = [];
  for (let i = 0; i < plan.cancelIds.length; i++) {
    const id = plan.cancelIds[i];
    onStatus?.(`Cancelling queued transfer #${id} (${i + 1} of ${plan.cancelIds.length})…`);
    // pull_cord keeps the vault frozen, so nothing can settle while we work through the list.
    const proof = await pullVaultCord({
      client,
      vault,
      rescueKeypair,
      safeRecipient: leftoverRecipient,
      cancelId: id,
    });
    const entry = {
      id,
      txHash: proof.txHash ?? undefined,
      ledger: proof.ledger ?? null,
      explorerUrl: proof.explorerUrl ?? undefined,
    };
    cancelled.push(entry);
    onCancelled?.(entry);
  }

  live = await read();
  const after = planUnfreeze(live.status.nextPendingId, live.pending);
  if (!after.ok) throw new Error(after.reason);
  if (after.cancelIds.length > 0) {
    throw new Error('Some queued transfers are still open. Run unfreeze again to cancel them.');
  }

  onStatus?.('Creating a new device key…');
  const hotKeypair = generateHotKeypair();
  // Save before submitting: the old key is being retired either way, and this way
  // the new key cannot be lost if the confirmation is slow.
  await saveDeviceKey(vault.vaultId, hotKeypair);

  const nonce = live.status.rescueNonce;
  const sig = signRescueAction(
    {
      action: 'ROTATE_KEY',
      networkPassphrase: DEFAULT_NETWORK_PASSPHRASE,
      contractId: vault.vaultId,
      newHotKey: hotKeypair.rawPublicKeyHex,
      unfreeze: true,
      nonce,
    },
    rescueKeypair,
  );

  onStatus?.('Unfreezing on Testnet…');
  let proof: (TxProof & { message?: string }) | null = null;
  let failure = 'Could not unfreeze the vault.';
  try {
    const res = await fetch('/api/relay/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sessionToken: vault.relayToken,
        contractId: vault.vaultId,
        fn: 'rotate_hot_key',
        args: [
          { type: 'bytesN', size: 32, value: hotKeypair.rawPublicKeyHex },
          { type: 'bool', value: true },
          relayArgU64(nonce),
          relayArgBytesN(3309, sig),
        ],
      }),
    });
    const body = (await res.json()) as TxProof & { message?: string };
    if (res.ok && body.ok) proof = body;
    else failure = body.message || body.errorMessage || body.errorCode || failure;
  } catch (err) {
    failure = err instanceof Error ? err.message : failure;
  }

  if (!proof) {
    // The request may have timed out after the transaction landed. Trust the chain.
    const check = await read();
    const rotated =
      !check.status.frozen &&
      check.status.hotKey.toLowerCase() === hotKeypair.rawPublicKeyHex.toLowerCase();
    if (!rotated) throw new Error(failure);
  }

  return {
    txHash: proof?.txHash ?? undefined,
    ledger: proof?.ledger ?? null,
    explorerUrl: proof?.explorerUrl ?? undefined,
    hotKeypair,
    cancelled,
  };
}

/**
 * Swaps the device key of an active vault with a rescue-signed `rotate_hot_key`, without freezing or
 * sweeping it. Queued transfers survive a rotation, so it refuses while any are waiting.
 */
export async function replaceDeviceKey(params: {
  client: PullCordClient;
  vault: SavedVaultMeta;
  rescueKeypair: RescueKeypair;
}): Promise<{ hotKeypair: HotKeypair; txHash?: string; ledger?: number | null; explorerUrl?: string }> {
  const { client, vault, rescueKeypair } = params;
  const read = () => client.getLiveState(vault.vaultId, [vault.vaultId]);

  const live = await read();
  if (live.status.frozen) throw new Error('This vault is frozen. Use the unfreeze card instead.');
  if (live.pending.some((p) => !p.cancelled && !p.settled)) {
    throw new Error('Transfers are waiting in the holding lane. If you did not queue them, pull the cord.');
  }

  const hotKeypair = generateHotKeypair();
  const nonce = live.status.rescueNonce;
  const sig = signRescueAction(
    {
      action: 'ROTATE_KEY',
      networkPassphrase: DEFAULT_NETWORK_PASSPHRASE,
      contractId: vault.vaultId,
      newHotKey: hotKeypair.rawPublicKeyHex,
      unfreeze: true,
      nonce,
    },
    rescueKeypair,
  );

  let proof: (TxProof & { message?: string }) | null = null;
  let failure = 'Could not replace the device key.';
  try {
    const res = await fetch('/api/relay/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sessionToken: vault.relayToken,
        contractId: vault.vaultId,
        fn: 'rotate_hot_key',
        args: [
          { type: 'bytesN', size: 32, value: hotKeypair.rawPublicKeyHex },
          { type: 'bool', value: true },
          relayArgU64(nonce),
          relayArgBytesN(3309, sig),
        ],
      }),
    });
    const body = (await res.json()) as TxProof & { message?: string };
    if (res.ok && body.ok) proof = body;
    else failure = body.message || body.errorMessage || body.errorCode || failure;
  } catch (err) {
    failure = err instanceof Error ? err.message : failure;
  }

  if (!proof) {
    // The request may have timed out after the transaction landed. Trust the chain.
    const check = await read();
    if (check.status.hotKey.toLowerCase() !== hotKeypair.rawPublicKeyHex.toLowerCase()) {
      throw new Error(failure);
    }
  }

  // Saved only once the vault has accepted it, so a failed attempt leaves the old key in place.
  await saveDeviceKey(vault.vaultId, hotKeypair);
  return {
    hotKeypair,
    txHash: proof?.txHash ?? undefined,
    ledger: proof?.ledger ?? null,
    explorerUrl: proof?.explorerUrl ?? undefined,
  };
}

export interface AllowlistResult {
  txHash?: string;
  ledger?: number | null;
  explorerUrl?: string;
}

/** Adds or removes a trusted address with a rescue-signed `set_allowlist`. */
export async function updateAllowlist(params: {
  client: PullCordClient;
  vault: SavedVaultMeta;
  rescueKeypair: RescueKeypair;
  target: string;
  allowed: boolean;
}): Promise<AllowlistResult> {
  const { client, vault, rescueKeypair, target, allowed } = params;
  const live = await client.getLiveState(vault.vaultId, [vault.vaultId]);
  const nonce = live.status.rescueNonce;
  const sig = signRescueAction(
    {
      action: 'SET_ALLOW',
      networkPassphrase: DEFAULT_NETWORK_PASSPHRASE,
      contractId: vault.vaultId,
      target,
      allowed,
      nonce,
    },
    rescueKeypair,
  );

  let proof: (TxProof & { message?: string }) | null = null;
  let failure = 'Could not change the trusted list.';
  try {
    const res = await fetch('/api/relay/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        sessionToken: vault.relayToken,
        contractId: vault.vaultId,
        fn: 'set_allowlist',
        args: [
          relayArgAddress(target),
          { type: 'bool', value: allowed },
          relayArgU64(nonce),
          relayArgBytesN(3309, sig),
        ],
      }),
    });
    const body = (await res.json()) as TxProof & { message?: string };
    if (res.ok && body.ok) proof = body;
    else failure = body.message || body.errorMessage || body.errorCode || failure;
  } catch (err) {
    failure = err instanceof Error ? err.message : failure;
  }

  // The request may have timed out after the transaction landed. Trust the chain.
  if (!proof && (await readAllowlisted(vault.vaultId, target)) !== allowed) {
    throw new Error(failure);
  }

  return {
    txHash: proof?.txHash ?? undefined,
    ledger: proof?.ledger ?? null,
    explorerUrl: proof?.explorerUrl ?? undefined,
  };
}
