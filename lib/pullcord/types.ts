/** Frozen DTOs and client interfaces for PullCord. */

export type AmountInput = string | number | bigint;

export type ActionTag =
  | 'SPEND_FAST'
  | 'QUEUE_TX'
  | 'PULL_CORD'
  | 'ROTATE_KEY'
  | 'SET_ALLOW';

export interface HotKeypair {
  algorithm: 'ed25519';
  publicKey: string;
  secretKey: string;
  seedHex: string;
  rawPublicKeyHex: string;
}

export interface RescueKeypair {
  algorithm: 'ml-dsa-65';
  publicKey: string;
  secretKey: string;
  seed: string;
  fingerprint: string;
}

export interface DigestBase {
  networkPassphrase: string;
  contractId: string;
  nonce: AmountInput;
}

export type DigestParams =
  | (DigestBase & {
      action: 'SPEND_FAST';
      token: string;
      to: string;
      amount: AmountInput;
    })
  | (DigestBase & {
      action: 'QUEUE_TX';
      token: string;
      to: string;
      amount: AmountInput;
    })
  | (DigestBase & {
      action: 'PULL_CORD';
      cancelId?: AmountInput | null;
      token: string;
      safeRecipient: string;
    })
  | (DigestBase & {
      action: 'ROTATE_KEY';
      newHotKey: string | Uint8Array;
      unfreeze: boolean;
    })
  | (DigestBase & {
      action: 'SET_ALLOW';
      target: string;
      allowed: boolean;
    });

export interface TxProof {
  ok: boolean;
  txHash?: string;
  ledger?: number;
  explorerUrl?: string;
  errorCode?: string;
  errorMessage?: string;
  status?: string;
  result?: unknown;
}

export type RelayArg =
  | { type: 'address'; value: string }
  | { type: 'i128'; value: string }
  | { type: 'u64'; value: string }
  | { type: 'u32'; value: number }
  | { type: 'bool'; value: boolean }
  | { type: 'bytes'; value: string }
  | { type: 'bytesN'; size: number; value: string }
  | { type: 'option'; value: RelayArg | null }
  | { type: 'vec'; items: RelayArg[] };

export interface ProvisionDemoRequest {
  hotPublicKey?: string;
  rescuePublicKey?: string;
  rescueSeed?: string;
  fastCap?: string;
  dailyCap?: string;
  delaySecs?: number;
  initialSpend?: string;
}

export interface DemoSession {
  id: string;
  sessionToken?: string;
  demoOnly: true;
  network: string;
  networkPassphrase: string;
  rpcUrl: string;
  explorerBaseUrl: string;
  contractIds: {
    testUsdc: string;
    pullCordVault: string;
    safeHavenVault: string;
  };
  oldAccount: {
    publicKey: string;
    secretKey: string;
    initialTusdc: string;
  };
  thiefAddress: string;
  coffeeMerchant?: string;
  hotKeypair: HotKeypair;
  rescueKeypair: RescueKeypair;
  config: {
    fastCap: string;
    dailyCap: string;
    delaySecs: number;
    fastCapRaw: string;
    dailyCapRaw: string;
    initialSpendRaw: string;
  };
  initialFastSpend?: {
    amountRaw: string;
    txHash?: string;
    ledger?: number;
    explorerUrl?: string;
  };
  txHashes: Record<string, string | undefined>;
  explorerUrls: Record<string, string | undefined>;
  createdAt: string;
}

export interface PendingTransfer {
  id: number;
  to: string;
  amount: string;
  token: string;
  executeAfter: number;
  cancelled: boolean;
  settled: boolean;
}

export interface VaultStatus {
  hotKey: string;
  rescuePubkeyHash: string;
  fastCap: string;
  dailyCap: string;
  delaySecs: number;
  frozen: boolean;
  hotNonce: number;
  rescueNonce: number;
  dailyBucket: number;
  dailySpent: string;
  nextPendingId: number;
}

export interface VaultState {
  contractId: string;
  network: string;
  rpcUrl: string;
  ledgerTimestamp: number;
  status: VaultStatus;
  balances: Record<string, string>;
  tokenId?: string;
  pending: PendingTransfer[];
}

export interface PullCordClientConfig {
  apiBaseUrl: string;
  rpcUrl: string;
  networkPassphrase: string;
  explorerBaseUrl?: string;
}

export interface QueueTransferResult {
  pendingId: number;
  executeAfter: number;
  txHash?: string;
  explorerUrl?: string;
  proof: TxProof;
}

export interface PullCordClientInterface {
  provisionDemoSession(input?: ProvisionDemoRequest): Promise<DemoSession>;
  simulateOldAccountDrain(session: DemoSession, amount: AmountInput): Promise<TxProof>;
  attemptDirectBypass(session: DemoSession, amount: AmountInput): Promise<TxProof>;
  queueLargeTransfer(
    session: DemoSession,
    amount: AmountInput,
    to?: string,
  ): Promise<QueueTransferResult>;
  pullEmergencyCord(
    session: DemoSession,
    pendingId: number | bigint,
  ): Promise<TxProof & { safeHaven?: string; sweptAmount?: string }>;
  retryStolenKeySpend(session: DemoSession, amount: AmountInput): Promise<TxProof>;
  getLiveState(
    contractId: string,
    addresses?: string[] | Record<string, string>,
  ): Promise<VaultState>;
}

export interface HealthResponse {
  ok: boolean;
  sponsorConfigured: boolean;
  network: string;
  protocolVersion: string;
  rpcUrl: string;
  contractIds: {
    testUsdc: string;
    pullCordWasmHash: string;
  };
}
