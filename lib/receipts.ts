'use client';

import { TESTNET_DEPLOYMENT } from './deployments';
import { formatTokenAmount } from './pullcord/crypto';

export const RECEIPTS_STORAGE_KEY = 'pullcord:receipts:v1';

export type ReceiptSource = 'demo' | 'protect';

export interface StoredReceipt {
  id: string;
  source: ReceiptSource;
  vaultId: string;
  title: string;
  subtitle?: string;
  amountFormatted?: string;
  status: 'confirmed' | 'rejected';
  txHash?: string | null;
  ledger?: number | null;
  explorerUrl?: string | null;
  errorCode?: string | null;
  errorMessage?: string | null;
  timestamp: string;
}

export interface LoadReceiptsResult {
  receipts: StoredReceipt[];
  storageAvailable: boolean;
}

function isSafeExplorerUrl(url: unknown): url is string {
  return typeof url === 'string' && /^https:\/\//i.test(url);
}

function sanitizeReceipt(raw: unknown): StoredReceipt | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<StoredReceipt>;
  if (
    typeof r.id !== 'string' ||
    (r.source !== 'demo' && r.source !== 'protect') ||
    typeof r.vaultId !== 'string' ||
    typeof r.title !== 'string' ||
    (r.status !== 'confirmed' && r.status !== 'rejected') ||
    typeof r.timestamp !== 'string'
  ) {
    return null;
  }
  return {
    id: r.id.slice(0, 128),
    source: r.source,
    vaultId: r.vaultId.slice(0, 64),
    title: r.title.slice(0, 140),
    subtitle: typeof r.subtitle === 'string' ? r.subtitle.slice(0, 180) : undefined,
    amountFormatted: typeof r.amountFormatted === 'string' ? r.amountFormatted.slice(0, 40) : undefined,
    status: r.status,
    txHash: typeof r.txHash === 'string' ? r.txHash.slice(0, 128) : null,
    ledger: typeof r.ledger === 'number' && Number.isFinite(r.ledger) ? r.ledger : null,
    explorerUrl: isSafeExplorerUrl(r.explorerUrl) ? r.explorerUrl : null,
    errorCode: typeof r.errorCode === 'string' ? r.errorCode.slice(0, 80) : null,
    errorMessage: typeof r.errorMessage === 'string' ? r.errorMessage.slice(0, 220) : null,
    timestamp: r.timestamp,
  };
}

export function loadStoredReceipts(): LoadReceiptsResult {
  if (typeof window === 'undefined') {
    return { receipts: [], storageAvailable: true };
  }
  try {
    const probeKey = `${RECEIPTS_STORAGE_KEY}:probe`;
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    const raw = window.localStorage.getItem(RECEIPTS_STORAGE_KEY);
    if (!raw) return { receipts: [], storageAvailable: true };
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return { receipts: [], storageAvailable: true };
    const receipts = parsed
      .map((item) => sanitizeReceipt(item))
      .filter((item): item is StoredReceipt => item !== null)
      .slice(0, 100);
    return { receipts, storageAvailable: true };
  } catch {
    return { receipts: [], storageAvailable: false };
  }
}

export function saveStoredReceipts(receipts: StoredReceipt[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const safe = receipts
      .map((item) => sanitizeReceipt(item))
      .filter((item): item is StoredReceipt => item !== null)
      .slice(0, 100);
    window.localStorage.setItem(RECEIPTS_STORAGE_KEY, JSON.stringify(safe));
    return true;
  } catch {
    return false;
  }
}

export function clearStoredReceipts(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(RECEIPTS_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function upsertReceipt(list: StoredReceipt[], next: StoredReceipt): StoredReceipt[] {
  const sanitized = sanitizeReceipt(next);
  if (!sanitized) return list;
  const idx = list.findIndex((item) => item.id === sanitized.id);
  if (idx !== -1) {
    const copy = list.slice();
    copy[idx] = sanitized;
    return copy;
  }
  return [sanitized, ...list].slice(0, 100);
}

export function buildReferenceReceipt(): StoredReceipt {
  const s = TESTNET_DEPLOYMENT.e2e.steps.initialFastSpend;
  return {
    id: `ref:${s.txHash}`,
    source: 'demo',
    vaultId: TESTNET_DEPLOYMENT.pullCordVaultContractId,
    title: 'Fast lane coffee spend',
    subtitle: 'Verified reference run (not from your session)',
    amountFormatted: formatTokenAmount(s.amountRaw ?? '150000000', 7),
    status: 'confirmed',
    txHash: s.txHash,
    ledger: s.ledger,
    explorerUrl: s.explorerUrl,
    timestamp: TESTNET_DEPLOYMENT.deployedAt ?? '',
  };
}
