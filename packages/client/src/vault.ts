import {
  BASE_FEE,
  Contract,
  Keypair,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  Address,
} from '@stellar/stellar-sdk';
import {
  buildDigest,
  parseTokenAmount,
  signHotAction,
  signRescueAction,
  bytesToHex,
} from './crypto.js';
import type {
  DemoSession,
  DigestParams,
  PullCordClientConfig,
  PullCordClientInterface,
  ProvisionDemoRequest,
  QueueTransferResult,
  RelayArg,
  TxProof,
  VaultState,
} from './types.js';

const BASE_DECIMALS = 7;

function assertOk(res: Response, body: unknown): void {
  if (!res.ok) {
    const message =
      typeof body === 'object' && body !== null && 'message' in body
        ? String((body as { message?: unknown }).message)
        : `HTTP ${res.status}`;
    throw new Error(message);
  }
}

export function explorerTxUrl(baseUrl: string, txHash: string): string {
  return `${baseUrl.replace(/\/$/, '')}/tx/${txHash}`;
}

export function explorerContractUrl(baseUrl: string, contractId: string): string {
  return `${baseUrl.replace(/\/$/, '')}/contract/${contractId}`;
}

export function explorerAccountUrl(baseUrl: string, accountId: string): string {
  return `${baseUrl.replace(/\/$/, '')}/account/${accountId}`;
}

export function toRawAmount(amount: string | number | bigint, decimals = BASE_DECIMALS): string {
  return parseTokenAmount(amount, decimals).toString();
}

function addressArg(value: string): RelayArg {
  return { type: 'address', value };
}

function i128Arg(value: string): RelayArg {
  return { type: 'i128', value };
}

function u64Arg(value: number | bigint | string): RelayArg {
  return { type: 'u64', value: String(value) };
}

function bytesNArg(size: number, value: Uint8Array | string): RelayArg {
  return {
    type: 'bytesN',
    size,
    value: typeof value === 'string' ? value : bytesToHex(value),
  };
}

export class PullCordClient implements PullCordClientInterface {
  readonly config: PullCordClientConfig;

  constructor(config: PullCordClientConfig) {
    this.config = config;
  }

  private apiUrl(path: string): string {
    return `${this.config.apiBaseUrl.replace(/\/$/, '')}${path}`;
  }

  private async apiJson<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(this.apiUrl(path), {
      ...init,
      headers: {
        'content-type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    assertOk(res, body);
    return body as T;
  }

  async provisionDemoSession(input: ProvisionDemoRequest = {}): Promise<DemoSession> {
    return this.apiJson<DemoSession>('/api/demo/provision', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async getLiveState(
    contractId: string,
    addresses?: string[] | Record<string, string>,
  ): Promise<VaultState> {
    const params = new URLSearchParams();
    if (Array.isArray(addresses)) {
      if (addresses.length > 0) params.set('addresses', addresses.join(','));
    } else if (addresses) {
      const values = Object.values(addresses).filter(Boolean);
      if (values.length > 0) params.set('addresses', values.join(','));
    }
    const query = params.toString();
    return this.apiJson<VaultState>(
      `/api/vault/${encodeURIComponent(contractId)}/state${query ? `?${query}` : ''}`,
    );
  }

  private async relayContract(
    session: DemoSession,
    contractId: string,
    fn: string,
    args: RelayArg[],
  ): Promise<TxProof> {
    return this.apiJson<TxProof>('/api/relay/submit', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: session.id,
        contractId,
        fn,
        args,
      }),
    });
  }

  async simulateOldAccountDrain(
    session: DemoSession,
    amount: string | number | bigint,
  ): Promise<TxProof> {
    const raw = toRawAmount(amount);
    const server = new rpc.Server(this.config.rpcUrl);
    const source = await server.getAccount(session.oldAccount.publicKey);
    const token = new Contract(session.contractIds.testUsdc);
    const tx = new TransactionBuilder(source, {
      fee: BASE_FEE,
      networkPassphrase: this.config.networkPassphrase,
    })
      .addOperation(
        token.call(
          'transfer',
          new Address(session.oldAccount.publicKey).toScVal(),
          new Address(session.thiefAddress).toScVal(),
          nativeToScVal(BigInt(raw), { type: 'i128' }),
        ),
      )
      .setTimeout(60)
      .build();
    const prepared = await server.prepareTransaction(tx);
    prepared.sign(Keypair.fromSecret(session.oldAccount.secretKey));
    return this.apiJson<TxProof>('/api/relay/submit', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: session.id,
        signedClassicXdr: prepared.toXDR(),
      }),
    });
  }

  async attemptDirectBypass(
    session: DemoSession,
    amount: string | number | bigint,
  ): Promise<TxProof> {
    const raw = toRawAmount(amount);
    return this.relayContract(session, session.contractIds.testUsdc, 'transfer', [
      addressArg(session.contractIds.pullCordVault),
      addressArg(session.thiefAddress),
      i128Arg(raw),
    ]);
  }

  async queueLargeTransfer(
    session: DemoSession,
    amount: string | number | bigint,
    to?: string,
  ): Promise<QueueTransferResult> {
    const raw = toRawAmount(amount);
    const recipient = to ?? session.thiefAddress;
    const state = await this.getLiveState(session.contractIds.pullCordVault);
    const nonce = state.status.hotNonce;
    const digestParams: DigestParams = {
      action: 'QUEUE_TX',
      networkPassphrase: this.config.networkPassphrase,
      contractId: session.contractIds.pullCordVault,
      token: session.contractIds.testUsdc,
      to: recipient,
      amount: raw,
      nonce,
    };
    const signature = signHotAction(digestParams, session.hotKeypair);
    const proof = await this.relayContract(
      session,
      session.contractIds.pullCordVault,
      'queue_transfer',
      [
        addressArg(session.contractIds.testUsdc),
        addressArg(recipient),
        i128Arg(raw),
        u64Arg(nonce),
        bytesNArg(64, signature),
      ],
    );
    if (!proof.ok) {
      const err = new Error(
        proof.errorMessage ?? `queue_transfer failed (${proof.errorCode ?? 'unknown'})`,
      );
      throw Object.assign(err, { proof });
    }
    let pendingId = Number(proof.result ?? 0);
    const after = await this.getLiveState(session.contractIds.pullCordVault);
    if (!pendingId && after.pending.length > 0) {
      pendingId = after.pending[after.pending.length - 1].id;
    }
    const pending = after.pending.find((p) => p.id === pendingId);
    return {
      pendingId,
      executeAfter: pending?.executeAfter ?? after.ledgerTimestamp + session.config.delaySecs,
      txHash: proof.txHash,
      explorerUrl: proof.explorerUrl,
      proof,
    };
  }

  async pullEmergencyCord(
    session: DemoSession,
    pendingId: number | bigint,
  ): Promise<TxProof & { safeHaven?: string; sweptAmount?: string }> {
    const state = await this.getLiveState(session.contractIds.pullCordVault, [
      session.contractIds.pullCordVault,
      session.contractIds.safeHavenVault,
    ]);
    const nonce = state.status.rescueNonce;
    const cancelId = Number(pendingId);
    const digestParams: DigestParams = {
      action: 'PULL_CORD',
      networkPassphrase: this.config.networkPassphrase,
      contractId: session.contractIds.pullCordVault,
      cancelId,
      token: session.contractIds.testUsdc,
      safeRecipient: session.contractIds.safeHavenVault,
      nonce,
    };
    const signature = signRescueAction(digestParams, session.rescueKeypair);
    const sweptBefore = state.balances[session.contractIds.pullCordVault] ?? '0';
    const proof = await this.relayContract(
      session,
      session.contractIds.pullCordVault,
      'pull_cord',
      [
        { type: 'option', value: u64Arg(cancelId) },
        addressArg(session.contractIds.testUsdc),
        addressArg(session.contractIds.safeHavenVault),
        u64Arg(nonce),
        bytesNArg(3309, signature),
      ],
    );
    return {
      ...proof,
      safeHaven: session.contractIds.safeHavenVault,
      sweptAmount: proof.ok ? sweptBefore : undefined,
    };
  }

  async retryStolenKeySpend(
    session: DemoSession,
    amount: string | number | bigint,
  ): Promise<TxProof> {
    const raw = toRawAmount(amount);
    const state = await this.getLiveState(session.contractIds.pullCordVault);
    const nonce = state.status.hotNonce;
    const digestParams: DigestParams = {
      action: 'SPEND_FAST',
      networkPassphrase: this.config.networkPassphrase,
      contractId: session.contractIds.pullCordVault,
      token: session.contractIds.testUsdc,
      to: session.thiefAddress,
      amount: raw,
      nonce,
    };
    const signature = signHotAction(digestParams, session.hotKeypair);
    const proof = await this.relayContract(
      session,
      session.contractIds.pullCordVault,
      'spend_fast',
      [
        addressArg(session.contractIds.testUsdc),
        addressArg(session.thiefAddress),
        i128Arg(raw),
        u64Arg(nonce),
        bytesNArg(64, signature),
      ],
    );
    return proof;
  }
}

/** Convenience factory matching the PullCordClient({...}) usage in the spec. */
export function createPullCordClient(config: PullCordClientConfig): PullCordClient {
  return new PullCordClient(config);
}
