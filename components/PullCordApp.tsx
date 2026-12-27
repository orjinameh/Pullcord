'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useReducedMotionSafe } from '@/lib/use-reduced-motion-safe';
import { Check, ChevronDown, Copy, FileCheck2, LogOut, Wallet } from 'lucide-react';
import { LogoMark } from '@/components/illustrations';
import { PullCordClient, type DemoSession } from '@/lib/pullcord';
import { formatTokenAmount, computeRescueFingerprint } from '@/lib/pullcord/crypto';
import { TESTNET_DEPLOYMENT } from '@/lib/deployments';
import {
  buildReplayInitialState,
  buildLiveInitialState,
  buildReplayProofsList,
  mergeProof,
  proofFromTx,
  type ProofRecord,
  type RunState,
} from '@/lib/proof-model';
import {
  buildReferenceReceipt,
  clearStoredReceipts,
  loadStoredReceipts,
  saveStoredReceipts,
  upsertReceipt,
  type StoredReceipt,
} from '@/lib/receipts';
import { solvePowChallenge } from '@/lib/pow-client';
import {
  disconnectWallet,
  readPersistedWallet,
  shortenAddress,
  type ConnectedWallet,
} from '@/lib/wallet';
import { HomeTab } from '@/components/tabs/HomeTab';
import { ProtectTab } from '@/components/tabs/ProtectTab';
import { TryItTab } from '@/components/tabs/TryItTab';
import type { SetupStage } from '@/components/DemoProgress';
import { ProofsDrawer } from '@/components/ProofsDrawer';
import { WalletModal } from '@/components/WalletModal';

type TabId = 'home' | 'protect' | 'demo';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'protect', label: 'Protect' },
  { id: 'demo', label: 'Demo' },
];

interface HealthResponse {
  ok: boolean;
  sponsorConfigured: boolean;
  sponsorLow?: boolean;
  network?: string;
  protocolVersion?: string;
}

function proofToStoredReceipt(record: ProofRecord, vaultId: string): StoredReceipt {
  return {
    id: `demo:${vaultId}:${record.id}:${record.txHash ?? record.errorCode ?? 'na'}`,
    source: 'demo',
    vaultId,
    title: record.title,
    subtitle: record.subtitle,
    amountFormatted: record.amountFormatted,
    status: record.kind === 'confirmed' ? 'confirmed' : 'rejected',
    txHash: record.txHash ?? null,
    ledger: record.ledger ?? null,
    explorerUrl: record.explorerUrl ?? null,
    errorCode: record.errorCode ?? null,
    errorMessage: record.errorMessage ?? null,
    timestamp: new Date().toISOString(),
  };
}

function parseTabHash(hash: string): TabId {
  const clean = hash.replace(/^#/, '').toLowerCase();
  if (clean === 'protect') return 'protect';
  if (clean === 'demo' || clean === 'try-it') return 'demo';
  return 'home';
}

/** Reads the line-per-stage reply from `/api/demo/provision`. */
async function readProvisionStream<T>(
  body: ReadableStream<Uint8Array>,
  onStage: (stage: SetupStage) => void,
): Promise<T> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let firstAt = 0;
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const message = JSON.parse(line);
      if (message.type === 'stage') {
        const stageAt = Date.now();
        firstAt = firstAt || stageAt;
        onStage({ step: message.step, total: message.total, label: message.label, firstAt, stageAt });
      } else if (message.type === 'done') {
        return message.session as T;
      } else {
        return { ...message, ok: false } as T;
      }
    }
    if (done) throw new Error('The setup was interrupted before it finished. Please try again.');
  }
}

export function PullCordApp() {
  const prefersReducedMotion = useReducedMotionSafe();
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [docVisible, setDocVisible] = useState(true);

  const [healthChecked, setHealthChecked] = useState(false);
  const [mode, setMode] = useState<'live' | 'replay'>('replay');
  const [sponsorLow, setSponsorLow] = useState(false);
  const [protocolVersion, setProtocolVersion] = useState<string>(
    TESTNET_DEPLOYMENT.protocolVersion,
  );

  const [session, setSession] = useState<DemoSession | null>(null);
  const [runState, setRunState] = useState<RunState>(() => buildReplayInitialState());
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [setupStage, setSetupStage] = useState<SetupStage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [proofsOpen, setProofsOpen] = useState(false);
  const [browserReceipts, setBrowserReceipts] = useState<StoredReceipt[]>([]);
  const [restoredFromStorage, setRestoredFromStorage] = useState(false);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [unreadReceipts, setUnreadReceipts] = useState(0);
  const [toastReceipt, setToastReceipt] = useState<StoredReceipt | null>(null);
  const [activeProtectVault, setActiveProtectVault] = useState<{
    vaultId: string;
    rescueFingerprint: string;
  } | null>(null);

  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [walletMenuOpen, setWalletMenuOpen] = useState(false);
  const [addrCopied, setAddrCopied] = useState(false);
  const [disclosuresOpen, setDisclosuresOpen] = useState(false);

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const unsavedRescueRef = useRef(false);
  const handleUnsavedRescue = useCallback((unsaved: boolean) => {
    unsavedRescueRef.current = unsaved;
  }, []);
  const mayDiscardRescue = useCallback(() => {
    if (!unsavedRescueRef.current) return true;
    return window.confirm(
      'Your rescue key is not saved yet. If you leave now it is lost for good and this vault can never be rescued. Leave anyway?',
    );
  }, []);
  const walletMenuRef = useRef<HTMLDivElement>(null);
  const receiptsRef = useRef<StoredReceipt[]>([]);
  const proofsOpenRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    proofsOpenRef.current = proofsOpen;
  }, [proofsOpen]);

  const client = useMemo(
    () =>
      new PullCordClient({
        apiBaseUrl: '',
        rpcUrl: process.env.NEXT_PUBLIC_RPC_URL ?? 'https://soroban-testnet.stellar.org',
        networkPassphrase:
          process.env.NEXT_PUBLIC_NETWORK_PASSPHRASE ??
          'Test SDF Network ; September 2015',
        explorerBaseUrl: 'https://stellar.expert/explorer/testnet',
      }),
    [],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHash = () => {
      const next = parseTabHash(window.location.hash);
      if (next !== 'protect' && !mayDiscardRescue()) {
        window.history.replaceState(null, '', '#protect');
        return;
      }
      setActiveTab(next);
    };
    const rafId = window.requestAnimationFrame(() => {
      if (window.location.hash) onHash();
      const saved = readPersistedWallet();
      if (saved) setWallet(saved);
      const loaded = loadStoredReceipts();
      setStorageAvailable(loaded.storageAvailable);
      receiptsRef.current = loaded.receipts;
      if (loaded.receipts.length > 0) {
        setBrowserReceipts(loaded.receipts);
        setRestoredFromStorage(true);
      }
    });
    window.addEventListener('hashchange', onHash);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('hashchange', onHash);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [mayDiscardRescue]);

  useEffect(() => {
    if (!walletMenuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (walletMenuRef.current && !walletMenuRef.current.contains(e.target as Node)) {
        setWalletMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [walletMenuOpen]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVis = () => setDocVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (!res.ok) throw new Error('Health check unavailable');
        const data = (await res.json()) as HealthResponse;
        if (!active) return;
        if (data.protocolVersion) setProtocolVersion(data.protocolVersion);
        const low = Boolean(data.sponsorLow);
        setSponsorLow(low);
        setMode(!low && data.sponsorConfigured ? 'live' : 'replay');
      } catch {
        if (active) setMode('replay');
      } finally {
        if (active) setHealthChecked(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const selectTab = useCallback((id: TabId) => {
    if (id !== 'protect' && !mayDiscardRescue()) return;
    setActiveTab(id);
    setError(null);
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${id}`);
    }
  }, [mayDiscardRescue]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = TABS.findIndex((t) => t.id === activeTab);
    if (idx === -1) return;
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TABS.length - 1;
    else return;
    e.preventDefault();
    const target = TABS[nextIdx];
    selectTab(target.id);
    tabRefs.current[nextIdx]?.focus();
  };

  const addReceipt = useCallback((receipt: StoredReceipt) => {
    const next = upsertReceipt(receiptsRef.current, receipt);
    receiptsRef.current = next;
    setBrowserReceipts(next);
    const saved = saveStoredReceipts(next);
    setStorageAvailable(saved);
    if (!proofsOpenRef.current) {
      setUnreadReceipts((count) => count + 1);
      setToastReceipt(receipt);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToastReceipt(null);
      }, 5000);
    }
  }, []);

  const handleOpenProofs = useCallback(() => {
    setProofsOpen(true);
    setUnreadReceipts(0);
    setToastReceipt(null);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  const handleClearReceipts = useCallback(() => {
    clearStoredReceipts();
    receiptsRef.current = [];
    setBrowserReceipts([]);
    setRestoredFromStorage(false);
    setUnreadReceipts(0);
  }, []);

  const provisionDemoWithPow = useCallback(async (): Promise<DemoSession> => {
    setBusyLabel('Securing request…');
    const pow = await solvePowChallenge();
    setBusyLabel('Preparing live Testnet vaults…');
    const res = await fetch('/api/demo/provision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
      body: JSON.stringify({ pow }),
    });
    type ProvisionReply = DemoSession & {
      ok?: boolean;
      errorCode?: string;
      message?: string;
    };
    let data: ProvisionReply;
    if (res.body && res.headers.get('content-type')?.includes('application/x-ndjson')) {
      try {
        data = await readProvisionStream<ProvisionReply>(res.body, setSetupStage);
      } finally {
        setSetupStage(null);
      }
    } else {
      // Refusals (rate limit, proof of work, low sponsor) arrive as ordinary JSON.
      data = (await res.json()) as ProvisionReply;
    }
    if (!res.ok || data.ok === false || !data.contractIds?.pullCordVault) {
      if (data.errorCode === 'SponsorLow') {
        setSponsorLow(true);
        setMode('replay');
      }
      throw new Error(data.message || data.errorCode || 'Could not provision demo session.');
    }
    return data;
  }, []);

  const ensureLiveSession = useCallback(async (): Promise<DemoSession> => {
    if (session) return session;
    const created = await provisionDemoWithPow();
    setSession(created);
    const initial = buildLiveInitialState(created);
    setRunState(initial);
    if (initial.initialFastSpendProof.txHash) {
      addReceipt(proofToStoredReceipt(initial.initialFastSpendProof, created.contractIds.pullCordVault));
    }
    return created;
  }, [session, provisionDemoWithPow, addReceipt]);

  const refreshLiveBalances = useCallback(
    async (activeSession: DemoSession) => {
      try {
        const live = await client.getLiveState(activeSession.contractIds.pullCordVault, [
          activeSession.oldAccount.publicKey,
          activeSession.contractIds.pullCordVault,
          activeSession.contractIds.safeHavenVault,
          activeSession.thiefAddress,
        ]);
        setRunState((prev) => ({
          ...prev,
          frozen: live.status.frozen,
          balances: {
            oldAccountRaw:
              live.balances[activeSession.oldAccount.publicKey] ?? prev.balances.oldAccountRaw,
            vaultRaw:
              live.balances[activeSession.contractIds.pullCordVault] ?? prev.balances.vaultRaw,
            safeHavenRaw:
              live.balances[activeSession.contractIds.safeHavenVault] ?? prev.balances.safeHavenRaw,
            thiefRaw:
              live.balances[activeSession.thiefAddress] ?? prev.balances.thiefRaw,
          },
        }));
      } catch {
        // Keep last confirmed balances if read refresh fails
      }
    },
    [client],
  );

  const handleStepOne = useCallback(async () => {
    setError(null);
    if (mode === 'replay') {
      const s = TESTNET_DEPLOYMENT.e2e.steps;
      const proofs = buildReplayProofsList().slice(0, 4);
      setRunState((prev) => ({
        ...prev,
        step: 1,
        pendingId: s.queueTransfer.pendingId ?? 1,
        executeAfter: s.queueTransfer.executeAfter ?? null,
        balances: {
          ...prev.balances,
          oldAccountRaw: s.finalState.oldAccountBalanceRaw,
          thiefRaw: s.finalState.thiefBalanceRaw,
        },
        proofs,
      }));
      return;
    }

    setBusy(true);
    try {
      const activeSession = await ensureLiveSession();
      // On a retry, do not drain the same wallet twice: it no longer holds enough.
      const alreadyDrained = runState.proofs.some(
        (p) => p.id === 'oldDrain' && p.kind === 'confirmed',
      );
      if (!alreadyDrained) {
        setBusyLabel('Simulating standard wallet drain ($4,500)…');
        const drain = await client.simulateOldAccountDrain(activeSession, '4500');
        if (!drain.ok) {
          throw new Error(drain.errorMessage ?? drain.errorCode ?? 'Wallet drain failed');
        }
        const drainProof = proofFromTx(
          'oldDrain',
          'Standard wallet drained',
          'Classic account emptied immediately',
          drain,
          activeSession.explorerBaseUrl,
          '4500',
        );
        setRunState((prev) => ({
          ...prev,
          proofs: mergeProof(prev.proofs, drainProof),
        }));
        addReceipt(proofToStoredReceipt(drainProof, activeSession.contractIds.pullCordVault));
      }

      setBusyLabel('Testing direct bypass rejection…');
      const bypass = await client.attemptDirectBypass(activeSession, '4500');
      const bypassProof = proofFromTx(
        'directBypass',
        'Direct bypass attempt',
        'Custom account blocked transfer()',
        bypass,
        activeSession.explorerBaseUrl,
        '4500',
      );
      setRunState((prev) => ({
        ...prev,
        proofs: mergeProof(prev.proofs, bypassProof),
      }));
      addReceipt(proofToStoredReceipt(bypassProof, activeSession.contractIds.pullCordVault));

      setBusyLabel('Queueing $4,500 transfer in holding lane…');
      const queued = await client.queueLargeTransfer(activeSession, '4500');
      const queueProof = proofFromTx(
        'queueTransfer',
        'Large transfer held',
        `Holding lane pending #${queued.pendingId}`,
        queued.proof,
        activeSession.explorerBaseUrl,
        '4500',
      );
      setRunState((prev) => ({
        ...prev,
        step: 1,
        pendingId: queued.pendingId,
        executeAfter: queued.executeAfter,
        proofs: mergeProof(prev.proofs, queueProof),
      }));
      addReceipt(proofToStoredReceipt(queueProof, activeSession.contractIds.pullCordVault));
      await refreshLiveBalances(activeSession);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setBusyLabel(null);
    }
  }, [mode, runState.proofs, ensureLiveSession, client, refreshLiveBalances, addReceipt]);

  const handleStepTwo = useCallback(async () => {
    setError(null);
    if (mode === 'replay') {
      const s = TESTNET_DEPLOYMENT.e2e.steps;
      const proofs = buildReplayProofsList().slice(0, 5);
      setRunState((prev) => ({
        ...prev,
        step: 2,
        frozen: true,
        sweptAmountRaw: s.pullCord.sweptAmountRaw ?? s.finalState.safeHavenBalanceRaw,
        balances: {
          ...prev.balances,
          vaultRaw: s.finalState.vaultBalanceRaw,
          safeHavenRaw: s.finalState.safeHavenBalanceRaw,
        },
        proofs,
      }));
      return;
    }

    if (!session || !runState.pendingId) {
      setError('Complete step 1 before pulling the emergency cord.');
      return;
    }

    setBusy(true);
    setBusyLabel('Signing ML-DSA-65 rescue in browser & sweeping funds…');
    try {
      const pulled = await client.pullEmergencyCord(session, runState.pendingId);
      if (!pulled.ok) {
        throw new Error(pulled.errorMessage ?? pulled.errorCode ?? 'Emergency cord pull failed');
      }
      const sweptRaw = pulled.sweptAmount ?? '0';
      const fingerprint = computeRescueFingerprint(session.rescueKeypair.publicKey);
      const pullProof = proofFromTx(
        'pullCord',
        'Emergency cord pulled',
        `Cancelled #${runState.pendingId}, froze key, swept to Safe Haven`,
        pulled,
        session.explorerBaseUrl,
        formatTokenAmount(sweptRaw, 7),
      );
      setRunState((prev) => ({
        ...prev,
        step: 2,
        frozen: true,
        sweptAmountRaw: sweptRaw,
        rescueFingerprint: fingerprint,
        proofs: mergeProof(prev.proofs, pullProof),
      }));
      addReceipt(proofToStoredReceipt(pullProof, session.contractIds.pullCordVault));
      await refreshLiveBalances(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setBusyLabel(null);
    }
  }, [mode, session, runState.pendingId, client, refreshLiveBalances, addReceipt]);

  const handleStepThree = useCallback(async () => {
    setError(null);
    if (mode === 'replay') {
      setRunState((prev) => ({
        ...prev,
        step: 3,
        proofs: buildReplayProofsList(),
      }));
      return;
    }

    if (!session) {
      setError('No active demo session found.');
      return;
    }

    setBusy(true);
    setBusyLabel('Testing stolen hot key after freeze ($5)…');
    try {
      const retry = await client.retryStolenKeySpend(session, '5');
      const retryProof = proofFromTx(
        'retryRevoked',
        'Stolen key retry ($5)',
        'Rejected because hot key is revoked',
        retry,
        session.explorerBaseUrl,
        '5',
      );
      setRunState((prev) => ({
        ...prev,
        step: 3,
        proofs: mergeProof(prev.proofs, retryProof),
      }));
      addReceipt(proofToStoredReceipt(retryProof, session.contractIds.pullCordVault));
      await refreshLiveBalances(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setBusyLabel(null);
    }
  }, [mode, session, client, refreshLiveBalances, addReceipt]);

  const handleReset = useCallback(async () => {
    setError(null);
    if (mode === 'replay') {
      setRunState(buildReplayInitialState());
      return;
    }
    setBusy(true);
    try {
      const fresh = await provisionDemoWithPow();
      setSession(fresh);
      const initial = buildLiveInitialState(fresh);
      setRunState(initial);
      if (initial.initialFastSpendProof.txHash) {
        addReceipt(proofToStoredReceipt(initial.initialFastSpendProof, fresh.contractIds.pullCordVault));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setBusyLabel(null);
    }
  }, [mode, provisionDemoWithPow, addReceipt]);

  const handleCopyAddress = async () => {
    if (!wallet) return;
    try {
      await navigator.clipboard.writeText(wallet.address);
      setAddrCopied(true);
      window.setTimeout(() => setAddrCopied(false), 1600);
    } catch {
      setAddrCopied(false);
    }
  };

  const handleDisconnect = async () => {
    if (!mayDiscardRescue()) return;
    await disconnectWallet();
    setWallet(null);
    setWalletMenuOpen(false);
  };

  const referenceReceipt = useMemo(() => buildReferenceReceipt(), []);

  const rescueCardInfo = useMemo(() => {
    if (activeTab === 'protect' && activeProtectVault) {
      return {
        vaultContractId: activeProtectVault.vaultId,
        rescueFingerprint: activeProtectVault.rescueFingerprint,
        isDemoKey: false,
      };
    }
    if (session) {
      return {
        vaultContractId: session.contractIds.pullCordVault,
        rescueFingerprint: runState.rescueFingerprint,
        isDemoKey: true,
      };
    }
    if (activeProtectVault) {
      return {
        vaultContractId: activeProtectVault.vaultId,
        rescueFingerprint: activeProtectVault.rescueFingerprint,
        isDemoKey: false,
      };
    }
    return {
      vaultContractId: runState.vaultContractId,
      rescueFingerprint: runState.rescueFingerprint,
      isDemoKey: true,
    };
  }, [activeTab, activeProtectVault, session, runState.vaultContractId, runState.rescueFingerprint]);

  const tabTransition = prefersReducedMotion
    ? { initial: { opacity: 1 }, animate: { opacity: 1 }, exit: { opacity: 1 } }
    : {
        initial: { opacity: 0, rotateX: 9, y: 18, scale: 0.97 },
        animate: { opacity: 1, rotateX: 0, y: 0, scale: 1 },
        exit: { opacity: 0, rotateX: -9, y: -14, scale: 0.95 },
      };

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col bg-[#EEF3F8] text-[#0E1B33]">
      <div aria-hidden="true" className="mesh-bg pointer-events-none fixed inset-0 z-0" />
      <div aria-hidden="true" className="grain-overlay pointer-events-none fixed inset-0 z-0" />

      <header className="print-hide sticky top-0 z-20 shrink-0 border-b border-[#0E1B33]/10 bg-[#EEF3F8]/95 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-2 gap-y-2 py-2 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:gap-x-3 sm:px-6 lg:flex-nowrap lg:py-2.5">
          <button
            type="button"
            onClick={() => selectTab('home')}
            className="flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] sm:min-h-0"
          >
            <LogoMark size={32} className="shrink-0" />
            <span className="font-display text-base font-extrabold tracking-tight text-[#0E1B33] sm:text-lg">
              PullCord
            </span>
          </button>

          {/* Row 2 on phones/tablet portrait: 3 tabs + compact status pill on mobile */}
          <div className="order-3 flex w-full items-center justify-between gap-2 lg:order-2 lg:w-auto lg:justify-center">
            <div
              role="tablist"
              aria-label="PullCord sections"
              onKeyDown={handleTabKeyDown}
              className="isolate flex items-center gap-1"
            >
              {TABS.map((tab, idx) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls={`panel-${tab.id}`}
                    id={`tab-${tab.id}`}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => selectTab(tab.id)}
                    className={`relative z-0 inline-flex min-h-[40px] shrink-0 items-center justify-center whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] sm:min-h-[36px] sm:px-4 sm:text-sm ${
                      isSelected ? 'text-white' : 'text-[#0E1B33]/70 hover:bg-white/60 hover:text-[#0E1B33]'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="active-tab-pill"
                        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                        className="absolute inset-0 -z-10 rounded-xl border-2 border-[#0E1B33] bg-[#0E1B33] shadow-[0_3px_0_rgba(14,27,51,0.35)]"
                      />
                    )}
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <span
              className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border-2 border-[#0E1B33] px-2 py-0.5 text-[10px] font-bold shadow-[0_2px_0_#0E1B33] sm:hidden ${
                mode === 'live' ? 'bg-[#10B5A0] text-white' : 'bg-[#FFCC66] text-[#0E1B33]'
              }`}
            >
              {!healthChecked
                ? 'Checking…'
                : mode === 'live'
                  ? `Live · P${protocolVersion}`
                  : 'Replay'}
            </span>
          </div>

          <div className="order-2 flex shrink-0 items-center gap-1.5 sm:gap-2 lg:order-3">
            <span
              className={`hidden items-center whitespace-nowrap rounded-full border-2 border-[#0E1B33] px-2.5 py-0.5 text-[11px] font-bold shadow-[0_2px_0_#0E1B33] sm:inline-flex ${
                mode === 'live' ? 'bg-[#10B5A0] text-white' : 'bg-[#FFCC66] text-[#0E1B33]'
              }`}
            >
              {!healthChecked
                ? 'Checking…'
                : mode === 'live'
                  ? `Live Testnet · Protocol ${protocolVersion}`
                  : 'Verified Replay'}
            </span>

            <button
              type="button"
              onClick={handleOpenProofs}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-white px-2.5 py-1 text-xs font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-[#DCE5F0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] sm:min-h-[34px]"
            >
              <FileCheck2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Proofs</span>
              {unreadReceipts > 0 && (
                <span
                  aria-label={`${unreadReceipts} new receipt${unreadReceipts === 1 ? '' : 's'}`}
                  className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FF5A47] px-1 font-mono text-[10px] font-bold leading-none text-white"
                >
                  {unreadReceipts > 9 ? '9+' : unreadReceipts}
                </span>
              )}
            </button>

            {wallet ? (
              <div ref={walletMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setWalletMenuOpen((o) => !o)}
                  aria-expanded={walletMenuOpen}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-[#E8FAF7] px-2 py-1 font-mono text-[11px] font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] sm:min-h-[34px] sm:px-2.5"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#10B5A0]" />
                  <span>{shortenAddress(wallet.address, 4, 3)}</span>
                </button>
                {walletMenuOpen && (
                  <div className="absolute right-0 mt-2 w-44 max-w-[calc(100vw-1.5rem)] rounded-xl border-2 border-[#0E1B33] bg-white p-1.5 shadow-[0_5px_0_#0E1B33]">
                    <button
                      type="button"
                      onClick={handleCopyAddress}
                      className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-[#0E1B33] hover:bg-[#EEF3F8] sm:min-h-0"
                    >
                      {addrCopied ? (
                        <Check className="h-3.5 w-3.5 text-[#0A7C6E]" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {addrCopied ? 'Copied!' : 'Copy address'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      className="flex min-h-[40px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-[#C93829] hover:bg-[#FFF0EE] sm:min-h-0"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      Disconnect
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setWalletModalOpen(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border-2 border-[#0E1B33] bg-[#0E1B33] px-2.5 py-1 text-xs font-bold text-white shadow-[0_2px_0_rgba(14,27,51,0.35)] hover:bg-[#1E2F54] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] sm:min-h-[34px] sm:px-3"
              >
                <Wallet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">Connect</span>
                <span className="hidden sm:inline">Connect wallet</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="scene-perspective relative z-10 flex flex-1 flex-col overflow-x-clip">
        <AnimatePresence initial={false} mode="wait">
          <motion.section
            key={activeTab}
            id={`panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`tab-${activeTab}`}
            initial={tabTransition.initial}
            animate={tabTransition.animate}
            exit={tabTransition.exit}
            transition={{ duration: prefersReducedMotion ? 0 : 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="preserve-3d flex w-full flex-1 flex-col"
          >
            {activeTab === 'home' && (
              <HomeTab
                isActive={docVisible && activeTab === 'home'}
                onProtect={() => selectTab('protect')}
                onWatchDemo={() => selectTab('demo')}
              />
            )}
            {activeTab === 'protect' && (
              <ProtectTab
                isActive={docVisible && activeTab === 'protect'}
                mode={mode}
                sponsorLow={sponsorLow}
                client={client}
                wallet={wallet}
                onOpenConnect={() => setWalletModalOpen(true)}
                onWatchDemo={() => selectTab('demo')}
                onReceipt={addReceipt}
                onActiveVaultChange={setActiveProtectVault}
                onUnsavedRescueChange={handleUnsavedRescue}
              />
            )}
            {activeTab === 'demo' && (
              <TryItTab
                isActive={docVisible && activeTab === 'demo'}
                mode={mode}
                checking={!healthChecked}
                sponsorLow={sponsorLow}
                runState={runState}
                busy={busy}
                busyLabel={busyLabel}
                setupStage={setupStage}
                error={error}
                onDismissError={() => setError(null)}
                onStepOne={handleStepOne}
                onStepTwo={handleStepTwo}
                onStepThree={handleStepThree}
                onReset={handleReset}
              />
            )}
          </motion.section>
        </AnimatePresence>
      </main>

      <footer className="print-hide relative z-10 mt-auto shrink-0 border-t border-[#0E1B33]/10 bg-[#EEF3F8] px-4 py-3 pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] text-center text-[11px] leading-snug text-[#0E1B33]/65 sm:px-14">
        <div className="sm:hidden">
          <button
            type="button"
            aria-expanded={disclosuresOpen}
            onClick={() => setDisclosuresOpen((open) => !open)}
            className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#0E1B33]/75 hover:bg-white/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A]"
          >
            <span>Disclosures</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${disclosuresOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
          {disclosuresOpen && (
            <p className="mt-1.5 text-[11px] leading-relaxed text-[#0E1B33]/65">
              Stellar Testnet · tUSDC is a demo token · throwaway demo keys run in your browser · fee envelope sponsored with Ed25519 under Protocol 30; rescue auth verifies native ML-DSA-65 inside Soroban.
            </p>
          )}
        </div>
        <p className="hidden sm:block">
          Stellar Testnet · tUSDC is a demo token · throwaway demo keys run in your browser · fee envelope sponsored with Ed25519 under Protocol 30; rescue auth verifies native ML-DSA-65 inside Soroban.
        </p>
      </footer>

      <AnimatePresence>
        {toastReceipt && !proofsOpen && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
            className="print-hide fixed bottom-[max(1rem,calc(env(safe-area-inset-bottom)+0.75rem))] right-[max(1rem,env(safe-area-inset-right))] z-40 flex items-center gap-3 rounded-xl border-2 border-[#0E1B33] bg-[#0E1B33] px-3.5 py-2.5 text-xs font-semibold text-white shadow-[0_4px_0_rgba(14,27,51,0.35)] sm:right-6"
          >
            <span>Receipt added</span>
            <button
              type="button"
              onClick={handleOpenProofs}
              className="min-h-[36px] rounded-lg bg-[#10B5A0] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0E9C8A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:min-h-0"
            >
              View proofs
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <ProofsDrawer
        open={proofsOpen}
        onClose={() => setProofsOpen(false)}
        referenceReceipt={referenceReceipt}
        browserReceipts={browserReceipts}
        restoredFromStorage={restoredFromStorage}
        storageAvailable={storageAvailable}
        onClearReceipts={handleClearReceipts}
        onRunDemo={() => selectTab('demo')}
        rescueFingerprint={rescueCardInfo.rescueFingerprint}
        vaultContractId={rescueCardInfo.vaultContractId}
        isDemoKey={rescueCardInfo.isDemoKey}
      />

      <WalletModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        onConnected={(connected) => setWallet(connected)}
        onGoToDemo={() => selectTab('demo')}
      />
    </div>
  );
}
