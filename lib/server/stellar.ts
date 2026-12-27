import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  Address,
  BASE_FEE,
  Keypair,
  Operation,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
  type Transaction,
  type FeeBumpTransaction,
} from '@stellar/stellar-sdk';
import { bytesToHex, hexToBytes } from '@/lib/pullcord/crypto';
import type { TxProof } from '@/lib/pullcord/types';
import {
  EXPLORER_BASE_URL,
  FRIENDBOT_URL,
  MAX_SPONSORED_FEE_STROOPS,
  NETWORK_PASSPHRASE,
  RPC_URL,
  explorerTxUrl,
  getSponsorKeypair,
  getTestUsdcContractId,
} from './config';

export const server = new rpc.Server(RPC_URL, {
  allowHttp: RPC_URL.startsWith('http://'),
});

const CONTRACT_ERRORS: Record<number, string> = {
  1: 'AlreadyInitialized',
  2: 'HotKeyRevoked',
  3: 'NotInitialized',
  4: 'InvalidAmount',
  5: 'SelfTransfer',
  6: 'ExceedsFastLane',
  7: 'PendingNotFound',
  8: 'AlreadyCancelled',
  9: 'TimelockNotElapsed',
  10: 'BadNonce',
  11: 'DirectAuthForbidden',
};

export function contractErrorName(code: number): string | undefined {
  return CONTRACT_ERRORS[code];
}

export function parseContractError(message: string): {
  code?: number;
  errorCode?: string;
} {
  const patterns = [
    /Error\(Contract,\s*#(\d+)\)/i,
    /contract error[^0-9]*(\d+)/i,
    /Contract,\s*#(\d+)/i,
  ];
  for (const re of patterns) {
    const m = re.exec(message);
    if (m) {
      const code = Number(m[1]);
      return { code, errorCode: contractErrorName(code) ?? `ContractError${code}` };
    }
  }
  return {};
}

export function proofFromSimulationError(message: string): TxProof {
  const parsed = parseContractError(message);
  return {
    ok: false,
    status: 'SIMULATION_FAILED',
    errorCode: parsed.errorCode ?? 'SimulationFailed',
    errorMessage: message.slice(0, 1200),
  };
}

function jsonSafe(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Uint8Array) return bytesToHex(value);
  if (Array.isArray(value)) return value.map(jsonSafe);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = jsonSafe(v);
    }
    return out;
  }
  return value;
}

export function friendbotBackoffMs(attempt: number): number {
  return 1000 * 2 ** attempt;
}

export async function fundWithFriendbot(
  address: string,
  opts: { maxRetries?: number; fetchImpl?: typeof fetch } = {},
): Promise<{ status: number; body: string; attempts: number }> {
  const maxRetries = opts.maxRetries ?? 3;
  const fetchImpl = opts.fetchImpl ?? fetch;
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetchImpl(
        `${FRIENDBOT_URL}?addr=${encodeURIComponent(address)}`,
        { method: 'GET' },
      );
      const body = await res.text();
      if (res.ok) return { status: res.status, body, attempts: attempt + 1 };
      if (
        res.status === 400 &&
        /already funded|account already exists|op_add/i.test(body)
      ) {
        return { status: res.status, body, attempts: attempt + 1 };
      }
      if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
        await sleep(friendbotBackoffMs(attempt));
        continue;
      }
      throw new Error(
        `Friendbot funding failed for ${address}: HTTP ${res.status} ${body.slice(0, 200)}`,
      );
    } catch (err) {
      lastError = err;
      if (
        attempt < maxRetries &&
        !(err instanceof Error && err.message.startsWith('Friendbot funding failed'))
      ) {
        await sleep(friendbotBackoffMs(attempt));
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Friendbot funding failed');
}

const sponsorReady = new Map<string, Promise<void>>();

export async function ensureSponsorFunded(): Promise<Keypair> {
  const sponsor = getSponsorKeypair();
  const key = sponsor.publicKey();
  let pending = sponsorReady.get(key);
  if (!pending) {
    pending = (async () => {
      try {
        await server.getAccount(key);
        return;
      } catch {
        await fundWithFriendbot(key);
        for (let i = 0; i < 10; i++) {
          await sleep(1000);
          try {
            await server.getAccount(key);
            return;
          } catch {
            // wait for friendbot's ledger to close
          }
        }
        throw new Error('Sponsor account not visible after Friendbot funding');
      }
    })();
    sponsorReady.set(key, pending);
    pending.catch(() => sponsorReady.delete(key));
  }
  await pending;
  return sponsor;
}

export async function waitForTransaction(
  txHash: string,
  timeoutMs = 55_000,
): Promise<rpc.Api.GetTransactionResponse> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const tx = await server.getTransaction(txHash);
    if (tx.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) {
      return tx;
    }
    await sleep(1000);
  }
  throw new Error(`Timed out waiting for transaction ${txHash}`);
}

export async function submitTransaction(
  tx: Transaction | FeeBumpTransaction,
): Promise<TxProof> {
  const txFee = BigInt(tx.fee);
  if (txFee > MAX_SPONSORED_FEE_STROOPS) {
    return {
      ok: false,
      status: 'REJECTED_FEE_CAP',
      errorCode: 'FeeCapExceeded',
      errorMessage: `Sponsored fee (${txFee.toString()} stroops) exceeds cap (${MAX_SPONSORED_FEE_STROOPS.toString()} stroops)`,
    };
  }
  const sent = await server.sendTransaction(tx);
  const txHash = sent.hash;
  const badSequence =
    sent.status === 'ERROR' && sent.errorResult?.result.type === 'txBadSeq';
  if (sent.status === 'TRY_AGAIN_LATER' || badSequence) {
    // Nothing was applied: another request is using the source account right now.
    return {
      ok: false,
      status: 'NOT_SENT',
      errorCode: 'NetworkBusy',
      errorMessage: 'Testnet is busy with another request. Please try again.',
    };
  }
  if (sent.status === 'ERROR') {
    let message = 'Transaction rejected by RPC';
    try {
      const errorResult = 'errorResult' in sent ? sent.errorResult : undefined;
      if (errorResult) message = errorResult.toXDR('base64');
    } catch {
      // ignore decode errors
    }
    const parsed = parseContractError(message);
    return {
      ok: false,
      txHash,
      status: 'ERROR',
      errorCode: parsed.errorCode ?? 'TransactionRejected',
      errorMessage: message.slice(0, 1200),
    };
  }
  const result = await waitForTransaction(txHash);
  if (result.status === rpc.Api.GetTransactionStatus.SUCCESS) {
    let decoded: unknown;
    if ('returnValue' in result && result.returnValue) {
      try {
        decoded = jsonSafe(scValToNative(result.returnValue));
      } catch {
        decoded = undefined;
      }
    }
    return {
      ok: true,
      txHash,
      ledger: result.ledger,
      explorerUrl: explorerTxUrl(txHash),
      status: 'SUCCESS',
      result: decoded,
    };
  }
  if (result.status === rpc.Api.GetTransactionStatus.FAILED) {
    let message = 'Transaction failed on-chain';
    try {
      const diagnostics = (result as unknown as { diagnosticEventsXdr?: unknown[] })
        .diagnosticEventsXdr;
      if (diagnostics && diagnostics.length > 0) {
        message = `${message}: ${JSON.stringify(diagnostics).slice(0, 800)}`;
      }
    } catch {
      // ignore
    }
    const parsed = parseContractError(message);
    return {
      ok: false,
      txHash,
      ledger: result.ledger,
      explorerUrl: explorerTxUrl(txHash),
      status: 'FAILED',
      errorCode: parsed.errorCode ?? 'TransactionFailed',
      errorMessage: message.slice(0, 1200),
    };
  }
  return {
    ok: false,
    txHash,
    status: String(result.status),
    errorCode: 'TransactionNotFinal',
    errorMessage: `Unexpected transaction status ${String(result.status)}`,
  };
}

const BUSY_RETRIES = 5;

/**
 * Every visitor shares one sponsor account, so two requests can pick the same sequence
 * number. A refused transaction is rebuilt with a fresh sequence number after a short,
 * random wait.
 */
async function retryWhileBusy(attempt: () => Promise<TxProof>): Promise<TxProof> {
  let proof = await attempt();
  for (let i = 0; i < BUSY_RETRIES && proof.status === 'NOT_SENT'; i++) {
    await sleep(1500 + Math.random() * 2000);
    proof = await attempt();
  }
  return proof;
}

export async function submitClassicOps(
  operations: ReturnType<typeof Operation.createAccount>[],
  source: Keypair = getSponsorKeypair(),
): Promise<TxProof> {
  await ensureSponsorFunded();
  return retryWhileBusy(async () => {
    const account = await server.getAccount(source.publicKey());
    const tx = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: NETWORK_PASSPHRASE,
    }).addOperation(operations[0]);
    for (const op of operations.slice(1)) tx.addOperation(op);
    const built = tx.setTimeout(120).build();
    built.sign(source);
    return submitTransaction(built);
  });
}

export function computeContractId(
  deployer: string,
  salt: Uint8Array,
  passphrase: string = NETWORK_PASSPHRASE,
): string {
  const networkId = createHash('sha256').update(passphrase).digest();
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId,
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({
          address: new Address(deployer).toScAddress(),
          salt,
        }),
      ),
    }),
  );
  const idBytes = createHash('sha256').update(Buffer.from(preimage.toXdr())).digest();
  return StrKey.encodeContract(idBytes);
}

export async function createContractFromWasmHash(opts: {
  wasmHash: Uint8Array | string;
  salt: Uint8Array;
  constructorArgs?: xdr.ScVal[];
  source?: Keypair;
}): Promise<TxProof & { contractId: string }> {
  const source = opts.source ?? (await ensureSponsorFunded());
  const wasmHashBytes =
    typeof opts.wasmHash === 'string' ? hexToBytes(opts.wasmHash) : opts.wasmHash;
  const contractId = computeContractId(source.publicKey(), opts.salt);
  const proof = await retryWhileBusy(async () => {
    const account = await server.getAccount(source.publicKey());
    const tx = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(
        Operation.createCustomContract({
          address: new Address(source.publicKey()),
          wasmHash: wasmHashBytes,
          salt: opts.salt,
          constructorArgs: opts.constructorArgs ?? [],
        }),
      )
      .setTimeout(120)
      .build();
    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      return proofFromSimulationError(sim.error);
    }
    if (rpc.Api.isSimulationRestore(sim)) {
      return {
        ok: false,
        status: 'SIMULATION_FAILED',
        errorCode: 'RestoreRequired',
      };
    }
    const assembled = rpc.assembleTransaction(tx, sim).build();
    assembled.sign(source);
    return submitTransaction(assembled);
  });
  return { ...proof, contractId };
}

export async function invokeContract(opts: {
  contractId: string;
  fn: string;
  args: xdr.ScVal[];
  source?: Keypair;
  auth?: xdr.SorobanAuthorizationEntry[];
  simulateOnly?: boolean;
}): Promise<TxProof> {
  const source = opts.source ?? (await ensureSponsorFunded());
  return retryWhileBusy(async () => {
    const account = await server.getAccount(source.publicKey());
    const tx = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(
        Operation.invokeContractFunction({
          contract: opts.contractId,
          function: opts.fn,
          args: opts.args,
          auth: opts.auth ?? [],
        }),
      )
      .setTimeout(120)
      .build();
    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) return proofFromSimulationError(sim.error);
    if (rpc.Api.isSimulationRestore(sim)) {
      return {
        ok: false,
        status: 'SIMULATION_FAILED',
        errorCode: 'RestoreRequired',
        errorMessage: 'Simulation requires ledger entry restoration',
      };
    }
    if (opts.simulateOnly) {
      const retval = sim.result?.retval;
      return {
        ok: true,
        status: 'SIMULATED',
        result: retval ? jsonSafe(scValToNative(retval)) : undefined,
      };
    }
    const assembled = rpc.assembleTransaction(tx, sim).build();
    assembled.sign(source);
    return submitTransaction(assembled);
  });
}

function credentialAddress(entry: xdr.SorobanAuthorizationEntry): string | undefined {
  const creds = entry.credentials;
  if (
    creds.type === 'sorobanCredentialsAddress' ||
    creds.type === 'sorobanCredentialsAddressV2'
  ) {
    try {
      return Address.fromScAddress(creds.value.address).toString();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function blankSignatureEntry(
  entry: xdr.SorobanAuthorizationEntry,
  expirationLedger: number,
): xdr.SorobanAuthorizationEntry {
  const creds = entry.credentials;
  if (
    creds.type !== 'sorobanCredentialsAddress' &&
    creds.type !== 'sorobanCredentialsAddressV2'
  ) {
    throw new Error('expected address credentials for custom account entry');
  }
  const old = creds.value;
  const newAddressCreds = new xdr.SorobanAddressCredentials({
    address: old.address,
    nonce: old.nonce,
    signatureExpirationLedger: expirationLedger,
    signature: xdr.ScVal.scvVoid(),
  });
  const newCreds =
    creds.type === 'sorobanCredentialsAddress'
      ? xdr.SorobanCredentials.sorobanCredentialsAddress(newAddressCreds)
      : xdr.SorobanCredentials.sorobanCredentialsAddressV2(newAddressCreds);
  return new xdr.SorobanAuthorizationEntry({
    credentials: newCreds,
    rootInvocation: entry.rootInvocation,
  });
}

export async function invokeDirectBypass(opts: {
  tokenId: string;
  vaultId: string;
  to: string;
  amountRaw: string;
}): Promise<TxProof> {
  const sponsor = await ensureSponsorFunded();
  const account = await server.getAccount(sponsor.publicKey());
  const args = [
    new Address(opts.vaultId).toScVal(),
    new Address(opts.to).toScVal(),
    nativeToScVal(BigInt(opts.amountRaw), { type: 'i128' }),
  ];

  const buildTx = (auth: xdr.SorobanAuthorizationEntry[]) =>
    new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(
        Operation.invokeContractFunction({
          contract: opts.tokenId,
          function: 'transfer',
          args,
          auth,
        }),
      )
      .setTimeout(120)
      .build();

  const recordTx = buildTx([]);
  const recorded = await server.simulateTransaction(recordTx, undefined, 'record');
  if (rpc.Api.isSimulationError(recorded)) {
    return proofFromSimulationError(recorded.error);
  }
  if (rpc.Api.isSimulationRestore(recorded)) {
    return {
      ok: false,
      status: 'SIMULATION_FAILED',
      errorCode: 'RestoreRequired',
      errorMessage: 'Recording simulation requires ledger entry restoration',
    };
  }
  const entries = recorded.result?.auth ?? [];
  const vaultEntry = entries.find((entry) => credentialAddress(entry) === opts.vaultId);
  if (!vaultEntry) {
    return {
      ok: false,
      status: 'SIMULATION_FAILED',
      errorCode: 'SimulationFailed',
      errorMessage: 'Recording simulation did not produce a vault auth entry',
    };
  }
  const expirationLedger = recorded.latestLedger + 100;
  const forcedEntry = blankSignatureEntry(vaultEntry, expirationLedger);
  const enforceTx = buildTx([forcedEntry]);
  const enforced = await server.simulateTransaction(enforceTx);
  if (rpc.Api.isSimulationError(enforced)) {
    const proof = proofFromSimulationError(enforced.error);
    if (/Error\(Auth,\s*InvalidAction\)/i.test(enforced.error)) {
      return {
        ...proof,
        errorCode: 'DirectAuthForbidden',
        errorMessage: `PullCordVault.__check_auth rejected direct token transfer (${enforced.error})`,
      };
    }
    return proof;
  }
  if (rpc.Api.isSimulationRestore(enforced)) {
    return {
      ok: false,
      status: 'SIMULATION_FAILED',
      errorCode: 'RestoreRequired',
      errorMessage: 'Enforced simulation requires ledger entry restoration',
    };
  }
  return {
    ok: false,
    status: 'SIMULATION_FAILED',
    errorCode: 'DirectAuthForbiddenExpected',
    errorMessage: 'Direct bypass simulation unexpectedly succeeded',
  };
}

export async function readContractWithAccount<T = unknown>(
  sourceAccount: Awaited<ReturnType<typeof server.getAccount>>,
  contractId: string,
  fn: string,
  args: xdr.ScVal[] = [],
): Promise<T> {
  const tx = new TransactionBuilder(sourceAccount, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      Operation.invokeContractFunction({
        contract: contractId,
        function: fn,
        args,
      }),
    )
    .setTimeout(60)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    throw Object.assign(new Error(`Simulation failed for ${fn}: ${sim.error}`), {
      statusCode: 502,
      errorCode: parseContractError(sim.error).errorCode ?? 'SimulationFailed',
    });
  }
  if (rpc.Api.isSimulationRestore(sim)) {
    throw Object.assign(new Error(`Restore required for ${fn}`), {
      statusCode: 502,
      errorCode: 'RestoreRequired',
    });
  }
  const retval = sim.result?.retval;
  if (!retval) return undefined as T;
  return scValToNative(retval) as T;
}

function pick<T = unknown>(obj: Record<string, unknown>, keys: string[]): T {
  for (const key of keys) {
    if (obj[key] !== undefined) return obj[key] as T;
  }
  throw new Error(`missing field ${keys[0]}`);
}

function hexField(value: unknown): string {
  if (value instanceof Uint8Array) return bytesToHex(value);
  if (typeof value === 'string') return value;
  if (Buffer.isBuffer(value)) return value.toString('hex');
  return bytesToHex(Uint8Array.from(value as ArrayLike<number>));
}

export async function getVaultState(contractId: string, addresses: string[] = []) {
  const sponsor = await ensureSponsorFunded();
  const account = await server.getAccount(sponsor.publicKey());
  const rawStatus = await readContractWithAccount<Record<string, unknown>>(
    account,
    contractId,
    'get_status',
    [],
  );
  if (!rawStatus || typeof rawStatus !== 'object') {
    throw Object.assign(new Error('Unexpected get_status response'), {
      statusCode: 502,
      errorCode: 'DecodeFailed',
    });
  }
  const status = {
    hotKey: hexField(pick(rawStatus, ['hot_key', 'hotKey'])),
    rescuePubkeyHash: hexField(pick(rawStatus, ['rescue_pubkey_hash', 'rescuePubkeyHash'])),
    fastCap: String(pick(rawStatus, ['fast_cap', 'fastCap'])),
    dailyCap: String(pick(rawStatus, ['daily_cap', 'dailyCap'])),
    delaySecs: Number(pick(rawStatus, ['delay_secs', 'delaySecs'])),
    frozen: Boolean(pick(rawStatus, ['frozen'])),
    hotNonce: Number(pick(rawStatus, ['hot_nonce', 'hotNonce'])),
    rescueNonce: Number(pick(rawStatus, ['rescue_nonce', 'rescueNonce'])),
    dailyBucket: Number(pick(rawStatus, ['daily_bucket', 'dailyBucket'])),
    dailySpent: String(pick(rawStatus, ['daily_spent', 'dailySpent'])),
    nextPendingId: Number(pick(rawStatus, ['next_pending_id', 'nextPendingId'])),
  };

  const tokenId = getTestUsdcContractId();
  const uniqueAddresses = Array.from(new Set([contractId, ...addresses]));
  const balances: Record<string, string> = {};
  if (tokenId) {
    for (const addr of uniqueAddresses) {
      try {
        const bal = await readContractWithAccount<bigint | string>(
          account,
          tokenId,
          'balance',
          [new Address(addr).toScVal()],
        );
        balances[addr] = String(bal);
      } catch {
        balances[addr] = '0';
      }
    }
  }

  const pending: Array<{
    id: number;
    to: string;
    amount: string;
    token: string;
    executeAfter: number;
    cancelled: boolean;
    settled: boolean;
  }> = [];
  // Read up to 200 queued transfers, a few at a time. Unfreezing needs to see every one,
  // and the client refuses to unfreeze if any id is missing from this list.
  const maxId = Math.min(status.nextPendingId - 1, 200);
  const readPending = async (id: number) => {
    try {
      const raw = await readContractWithAccount<Record<string, unknown> | null>(
        account,
        contractId,
        'get_pending',
        [nativeToScVal(BigInt(id), { type: 'u64' })],
      );
      if (!raw || typeof raw !== 'object') return null;
      return {
        id: Number(pick(raw, ['id'])),
        to: String(pick(raw, ['to'])),
        amount: String(pick(raw, ['amount'])),
        token: String(pick(raw, ['token'])),
        executeAfter: Number(pick(raw, ['execute_after', 'executeAfter'])),
        cancelled: Boolean(pick(raw, ['cancelled'])),
        settled: Boolean(pick(raw, ['settled'])),
      };
    } catch {
      // Skip unreadable pending entries.
      return null;
    }
  };
  for (let start = 1; start <= maxId; start += 8) {
    const ids = Array.from({ length: Math.min(8, maxId - start + 1) }, (_, i) => start + i);
    for (const entry of await Promise.all(ids.map(readPending))) {
      if (entry) pending.push(entry);
    }
  }

  let ledgerTimestamp = Math.floor(Date.now() / 1000);
  try {
    const latest = await server.getLatestLedger();
    const closeTime = Number(latest.closeTime);
    if (Number.isFinite(closeTime) && closeTime > 0) ledgerTimestamp = closeTime;
  } catch {
    // Fall back to local clock if RPC close time lookup fails.
  }

  return {
    contractId,
    network: 'testnet',
    rpcUrl: RPC_URL,
    ledgerTimestamp,
    status,
    balances,
    tokenId,
    pending,
  };
}

export function parseSignedXdr(xdrString: string): {
  tx: Transaction | FeeBumpTransaction;
  innerSource: string;
  inner: Transaction;
} {
  const parsed = TransactionBuilder.fromXDR(xdrString, NETWORK_PASSPHRASE);
  if ('innerTransaction' in parsed) {
    return {
      tx: parsed,
      inner: parsed.innerTransaction,
      innerSource: parsed.innerTransaction.source,
    };
  }
  return { tx: parsed, inner: parsed, innerSource: parsed.source };
}

export async function submitSignedClassicXdr(signedXdr: string): Promise<TxProof> {
  await ensureSponsorFunded();
  const { tx, innerSource } = parseSignedXdr(signedXdr);
  const sourceKeypair = Keypair.fromPublicKey(innerSource);
  const envelope = tx.toEnvelope();
  const sigs =
    envelope.type === 'envelopeTypeTx'
      ? envelope.v1.signatures
      : envelope.type === 'envelopeTypeTxFeeBump'
        ? envelope.feeBump.tx.innerTx.type === 'envelopeTypeTx'
          ? envelope.feeBump.tx.innerTx.v1.signatures
          : []
        : envelope.v0.signatures;
  const hint = sourceKeypair.signatureHint();
  const hasSourceSig = sigs.some(
    (sig) => Buffer.compare(Buffer.from(sig.hint.toBytes()), Buffer.from(hint)) === 0,
  );
  if (!hasSourceSig) {
    throw Object.assign(
      new Error('signedClassicXdr is not signed by its source account'),
      { statusCode: 400, errorCode: 'InvalidSignature' },
    );
  }
  return submitTransaction(tx);
}

export { EXPLORER_BASE_URL, RPC_URL, NETWORK_PASSPHRASE };
