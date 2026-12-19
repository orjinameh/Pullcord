import testnetData from '@/deployments/testnet.json';

export interface ReplayStep {
  amount?: string;
  amountRaw?: string;
  pendingId?: number;
  executeAfter?: number;
  sweptAmountRaw?: string;
  sweptAmount?: string;
  safeHaven?: string;
  expectedErrorCode?: string;
  ok: boolean;
  txHash: string | null;
  ledger: number | null;
  status: string | null;
  explorerUrl: string | null;
  errorCode: string | null;
  errorMessage: string | null;
}

export interface TestnetDeployment {
  network: string;
  networkPassphrase: string;
  rpcUrl: string;
  explorerBaseUrl: string;
  protocolVersion: string;
  sponsorPublicKey: string;
  testUsdcContractId: string;
  testUsdcWasmHash: string;
  pullCordVaultWasmHash: string;
  token: {
    symbol: string;
    decimals: number;
  };
  deployTxs: Record<string, string>;
  deployExplorerUrls: Record<string, string>;
  deployedAt: string;
  demoSessionId: string;
  pullCordVaultContractId: string;
  safeHavenContractId: string;
  demoAccounts: {
    oldAccount: string;
    thiefAddress: string;
    coffeeMerchant: string;
    hotPublicKey: string;
    rescuePublicKeyFingerprint: string;
  };
  demoVaultConfig: {
    fastCap: string;
    dailyCap: string;
    delaySecs: number;
    fastCapRaw: string;
    dailyCapRaw: string;
    initialSpendRaw: string;
  };
  e2e: {
    ranAt: string;
    ok: boolean;
    steps: {
      initialFastSpend: ReplayStep;
      oldAccountDrain: ReplayStep;
      directBypassRejected: ReplayStep;
      queueTransfer: ReplayStep;
      pullCord: ReplayStep;
      retryStolenKeySpendRejected: ReplayStep;
      finalState: {
        frozen: boolean;
        hotNonce: number;
        rescueNonce: number;
        vaultBalanceRaw: string;
        safeHavenBalanceRaw: string;
        thiefBalanceRaw: string;
        oldAccountBalanceRaw: string;
        pendingCancelled: boolean;
        pendingSettled: boolean;
      };
    };
  };
  e2eTxHashes: Record<string, string>;
  e2eExplorerUrls: Record<string, string>;
  e2eUpdatedAt: string;
}

export const TESTNET_DEPLOYMENT = testnetData as unknown as TestnetDeployment;
