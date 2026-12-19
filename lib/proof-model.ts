import { TESTNET_DEPLOYMENT } from './deployments';
import { formatTokenAmount, explorerContractUrl, explorerTxUrl } from './pullcord/crypto';
import type { DemoSession, TxProof } from './pullcord/types';

export type ProofKind =
  | 'fastSpend'
  | 'oldDrain'
  | 'directBypass'
  | 'queueTransfer'
  | 'pullCord'
  | 'retryRevoked';

export interface ProofRecord {
  id: ProofKind;
  title: string;
  subtitle: string;
  kind: 'confirmed' | 'rejected';
  txHash?: string | null;
  explorerUrl?: string | null;
  ledger?: number | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  amountFormatted?: string;
}

export interface BalancesSnapshot {
  oldAccountRaw: string;
  vaultRaw: string;
  safeHavenRaw: string;
  thiefRaw: string;
}

export interface RunState {
  mode: 'live' | 'replay';
  step: 0 | 1 | 2 | 3;
  pendingId: number | null;
  executeAfter: number | null;
  delaySecs: number;
  frozen: boolean;
  sweptAmountRaw: string | null;
  rescueFingerprint: string;
  vaultContractId: string;
  safeHavenContractId: string;
  tokenContractId: string;
  explorerBaseUrl: string;
  balances: BalancesSnapshot;
  proofs: ProofRecord[];
  initialFastSpendProof: ProofRecord;
}

export function buildReplayInitialState(): RunState {
  const d = TESTNET_DEPLOYMENT;
  const s = d.e2e.steps;
  const initialFastSpendProof: ProofRecord = {
    id: 'fastSpend',
    title: 'Fast lane coffee spend',
    subtitle: 'Instant small spend under daily cap',
    kind: 'confirmed',
    txHash: s.initialFastSpend.txHash,
    explorerUrl: s.initialFastSpend.explorerUrl,
    ledger: s.initialFastSpend.ledger,
    amountFormatted: formatTokenAmount(s.initialFastSpend.amountRaw ?? '150000000', 7),
  };

  return {
    mode: 'replay',
    step: 0,
    pendingId: null,
    executeAfter: null,
    delaySecs: d.demoVaultConfig.delaySecs,
    frozen: false,
    sweptAmountRaw: null,
    rescueFingerprint: d.demoAccounts.rescuePublicKeyFingerprint,
    vaultContractId: d.pullCordVaultContractId,
    safeHavenContractId: d.safeHavenContractId,
    tokenContractId: d.testUsdcContractId,
    explorerBaseUrl: d.explorerBaseUrl,
    balances: {
      oldAccountRaw: '50000000000',
      vaultRaw: s.pullCord.sweptAmountRaw ?? '49850000000',
      safeHavenRaw: '0',
      thiefRaw: '0',
    },
    proofs: [initialFastSpendProof],
    initialFastSpendProof,
  };
}

export function buildReplayProofsList(): ProofRecord[] {
  const d = TESTNET_DEPLOYMENT;
  const s = d.e2e.steps;
  return [
    {
      id: 'fastSpend',
      title: 'Fast lane coffee spend',
      subtitle: 'Instant small spend under cap',
      kind: 'confirmed',
      txHash: s.initialFastSpend.txHash,
      explorerUrl: s.initialFastSpend.explorerUrl,
      ledger: s.initialFastSpend.ledger,
      amountFormatted: formatTokenAmount(s.initialFastSpend.amountRaw ?? '150000000', 7),
    },
    {
      id: 'oldDrain',
      title: 'Standard wallet drained',
      subtitle: 'Classic account emptied immediately',
      kind: 'confirmed',
      txHash: s.oldAccountDrain.txHash,
      explorerUrl: s.oldAccountDrain.explorerUrl,
      ledger: s.oldAccountDrain.ledger,
      amountFormatted: s.oldAccountDrain.amount ?? '4500',
    },
    {
      id: 'directBypass',
      title: 'Direct bypass attempt',
      subtitle: 'Custom account blocked transfer()',
      kind: 'rejected',
      txHash: null,
      explorerUrl: null,
      errorCode: s.directBypassRejected.errorCode,
      errorMessage: s.directBypassRejected.errorMessage,
      amountFormatted: s.directBypassRejected.amount ?? '4500',
    },
    {
      id: 'queueTransfer',
      title: 'Large transfer queued',
      subtitle: `Held for ${d.demoVaultConfig.delaySecs}s in timelock lane`,
      kind: 'confirmed',
      txHash: s.queueTransfer.txHash,
      explorerUrl: s.queueTransfer.explorerUrl,
      ledger: s.queueTransfer.ledger,
      amountFormatted: s.queueTransfer.amount ?? '4500',
    },
    {
      id: 'pullCord',
      title: 'Emergency cord pulled',
      subtitle: 'ML-DSA-65 cancelled, froze & swept',
      kind: 'confirmed',
      txHash: s.pullCord.txHash,
      explorerUrl: s.pullCord.explorerUrl,
      ledger: s.pullCord.ledger,
      amountFormatted: formatTokenAmount(s.pullCord.sweptAmountRaw ?? '49850000000', 7),
    },
    {
      id: 'retryRevoked',
      title: 'Stolen key retried',
      subtitle: 'Vault rejected revoked hot key',
      kind: 'rejected',
      txHash: null,
      explorerUrl: null,
      errorCode: s.retryStolenKeySpendRejected.errorCode,
      errorMessage: s.retryStolenKeySpendRejected.errorMessage,
      amountFormatted: s.retryStolenKeySpendRejected.amount ?? '5',
    },
  ];
}

export function buildLiveInitialState(session: DemoSession): RunState {
  const spendRaw = session.initialFastSpend?.amountRaw ?? session.config.initialSpendRaw;
  const vaultInitialRaw = (BigInt(50000000000) - BigInt(spendRaw)).toString();
  const initialFastSpendProof: ProofRecord = {
    id: 'fastSpend',
    title: 'Fast lane coffee spend',
    subtitle: 'Instant small spend under cap',
    kind: 'confirmed',
    txHash: session.initialFastSpend?.txHash ?? null,
    explorerUrl:
      session.initialFastSpend?.explorerUrl ??
      (session.initialFastSpend?.txHash
        ? explorerTxUrl(session.explorerBaseUrl, session.initialFastSpend.txHash)
        : null),
    ledger: session.initialFastSpend?.ledger ?? null,
    amountFormatted: formatTokenAmount(spendRaw, 7),
  };

  return {
    mode: 'live',
    step: 0,
    pendingId: null,
    executeAfter: null,
    delaySecs: session.config.delaySecs,
    frozen: false,
    sweptAmountRaw: null,
    rescueFingerprint: session.rescueKeypair.fingerprint,
    vaultContractId: session.contractIds.pullCordVault,
    safeHavenContractId: session.contractIds.safeHavenVault,
    tokenContractId: session.contractIds.testUsdc,
    explorerBaseUrl: session.explorerBaseUrl,
    balances: {
      oldAccountRaw: '50000000000',
      vaultRaw: vaultInitialRaw,
      safeHavenRaw: '0',
      thiefRaw: '0',
    },
    proofs: [initialFastSpendProof],
    initialFastSpendProof,
  };
}

export function proofFromTx(
  id: ProofKind,
  title: string,
  subtitle: string,
  tx: TxProof,
  explorerBaseUrl: string,
  amountFormatted?: string,
): ProofRecord {
  const isRejected = !tx.ok && tx.status === 'SIMULATION_FAILED';
  return {
    id,
    title,
    subtitle,
    kind: isRejected ? 'rejected' : 'confirmed',
    txHash: isRejected ? null : tx.txHash ?? null,
    explorerUrl: isRejected
      ? null
      : tx.explorerUrl ?? (tx.txHash ? explorerTxUrl(explorerBaseUrl, tx.txHash) : null),
    ledger: tx.ledger ?? null,
    errorCode: tx.errorCode ?? null,
    errorMessage: tx.errorMessage ?? null,
    amountFormatted,
  };
}

export function mergeProof(proofs: ProofRecord[], next: ProofRecord): ProofRecord[] {
  const idx = proofs.findIndex((p) => p.id === next.id);
  if (idx === -1) return [...proofs, next];
  const updated = proofs.slice();
  updated[idx] = next;
  return updated;
}

export function shortHash(value: string, head = 6, tail = 4): string {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function safeContractLink(baseUrl: string, contractId: string): string {
  return explorerContractUrl(baseUrl, contractId);
}
