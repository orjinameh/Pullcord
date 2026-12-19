'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { TESTNET_DEPLOYMENT } from '@/lib/deployments';
import {
  PullCordClient,
  formatTokenAmount,
  type DemoSession,
  type HealthResponse,
} from '@/lib/pullcord';
import {
  buildLiveInitialState,
  buildReplayInitialState,
  buildReplayProofsList,
  proofFromTx,
  type ProofRecord,
  type RunState,
} from '@/lib/proof-model';
import { OverviewTab } from './tabs/OverviewTab';
import { TryItTab } from './tabs/TryItTab';
import { HowItWorksTab } from './tabs/HowItWorksTab';
import { ProofsTab } from './tabs/ProofsTab';
import { WhyItMattersTab } from './tabs/WhyItMattersTab';

type TabId = 'overview' | 'try-it' | 'how-it-works' | 'proofs' | 'why-it-matters';

const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'try-it', label: 'Try it' },
  { id: 'how-it-works', label: 'How it works' },
  { id: 'proofs', label: 'Proofs' },
  { id: 'why-it-matters', label: 'Why it matters' },
];

const VALID_TAB_IDS = new Set<TabId>(TABS.map((t) => t.id));

function parseTabHash(hash: string): TabId {
  const cleaned = hash.replace(/^#/, '') as TabId;
  return VALID_TAB_IDS.has(cleaned) ? cleaned : 'overview';
}

function mergeProof(list: ProofRecord[], next: ProofRecord): ProofRecord[] {
  const idx = list.findIndex((p) => p.id === next.id);
  if (idx === -1) return [...list, next];
  const copy = [...list];
  copy[idx] = next;
  return copy;
}

export function PullCordApp() {
  const prefersReducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [docVisible, setDocVisible] = useState(true);
  const [mode, setMode] = useState<'live' | 'replay'>('replay');
  const [protocolVersion, setProtocolVersion] = useState<string>(
    TESTNET_DEPLOYMENT.protocolVersion,
  );
  const [healthChecked, setHealthChecked] = useState(false);

  const [session, setSession] = useState<DemoSession | null>(null);
  const [runState, setRunState] = useState<RunState>(() => buildReplayInitialState());
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const client = useMemo(
    () =>
      new PullCordClient({
        apiBaseUrl: '',
        rpcUrl:
          process.env.NEXT_PUBLIC_RPC_URL ?? 'https://soroban-testnet.stellar.org',
        networkPassphrase:
          process.env.NEXT_PUBLIC_NETWORK_PASSPHRASE ??
          'Test SDF Network ; September 2015',
        explorerBaseUrl: 'https://stellar.expert/explorer/testnet',
      }),
    [],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHash = () => setActiveTab(parseTabHash(window.location.hash));
    const rafId = window.requestAnimationFrame(() => {
      if (window.location.hash) {
        onHash();
      }
    });
    window.addEventListener('hashchange', onHash);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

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
        if (data.sponsorConfigured) {
          setMode('live');
        } else {
          setMode('replay');
          setRunState(buildReplayInitialState());
        }
      } catch {
        if (!active) return;
        setMode('replay');
        setRunState(buildReplayInitialState());
      } finally {
        if (active) setHealthChecked(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const selectTab = useCallback((id: TabId) => {
    setActiveTab(id);
    if (typeof window !== 'undefined' && window.location.hash !== `#${id}`) {
      window.history.replaceState(null, '', `#${id}`);
    }
  }, []);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = TABS.findIndex((t) => t.id === activeTab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = (idx + 1) % TABS.length;
      selectTab(TABS[next].id);
      tabRefs.current[next]?.focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = (idx - 1 + TABS.length) % TABS.length;
      selectTab(TABS[prev].id);
      tabRefs.current[prev]?.focus();
    }
  };

  const ensureLiveSession = useCallback(async (): Promise<DemoSession> => {
    if (session) return session;
    setBusyLabel('Provisioning demo vault on Testnet…');
    const created = await client.provisionDemoSession();
    setSession(created);
    setRunState(buildLiveInitialState(created));
    return created;
  }, [client, session]);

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
      setBusyLabel('Simulating standard wallet drain ($4,500)…');
      const drain = await client.simulateOldAccountDrain(activeSession, '4500');
      setRunState((prev) => ({
        ...prev,
        proofs: mergeProof(
          prev.proofs,
          proofFromTx(
            'oldDrain',
            'Standard wallet drained',
            'Classic account emptied immediately',
            drain,
            activeSession.explorerBaseUrl,
            '4500',
          ),
        ),
      }));

      setBusyLabel('Testing direct bypass rejection…');
      const bypass = await client.attemptDirectBypass(activeSession, '4500');
      setRunState((prev) => ({
        ...prev,
        proofs: mergeProof(
          prev.proofs,
          proofFromTx(
            'directBypass',
            'Direct bypass attempt',
            'Custom account blocked transfer()',
            bypass,
            activeSession.explorerBaseUrl,
            '4500',
          ),
        ),
      }));

      setBusyLabel('Queueing $4,500 transfer in holding lane…');
      const queued = await client.queueLargeTransfer(activeSession, '4500');
      setRunState((prev) => ({
        ...prev,
        step: 1,
        pendingId: queued.pendingId,
        executeAfter: queued.executeAfter,
        proofs: mergeProof(
          prev.proofs,
          proofFromTx(
            'queueTransfer',
            'Large transfer queued',
            `Held for ${activeSession.config.delaySecs}s in timelock lane`,
            queued.proof,
            activeSession.explorerBaseUrl,
            '4500',
          ),
        ),
      }));
      await refreshLiveBalances(activeSession);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setBusyLabel(null);
    }
  }, [mode, ensureLiveSession, client, refreshLiveBalances]);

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

    setBusy(true);
    try {
      const activeSession = session ?? (await ensureLiveSession());
      const pendingId = runState.pendingId ?? 1;
      setBusyLabel('Signing ML-DSA-65 rescue & sweeping to Safe Haven…');
      const rescued = await client.pullEmergencyCord(activeSession, pendingId);
      if (!rescued.ok) {
        throw new Error(
          rescued.errorMessage ?? `Emergency cord failed (${rescued.errorCode ?? 'error'})`,
        );
      }
      setRunState((prev) => ({
        ...prev,
        step: 2,
        frozen: true,
        sweptAmountRaw: rescued.sweptAmount ?? null,
        proofs: mergeProof(
          prev.proofs,
          proofFromTx(
            'pullCord',
            'Emergency cord pulled',
            'ML-DSA-65 cancelled, froze & swept',
            rescued,
            activeSession.explorerBaseUrl,
            rescued.sweptAmount ? formatTokenAmount(rescued.sweptAmount, 7) : undefined,
          ),
        ),
      }));
      await refreshLiveBalances(activeSession);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setBusyLabel(null);
    }
  }, [mode, session, ensureLiveSession, runState.pendingId, client, refreshLiveBalances]);

  const handleStepThree = useCallback(async () => {
    setError(null);
    if (mode === 'replay') {
      setRunState((prev) => ({ ...prev, step: 3, proofs: buildReplayProofsList() }));
      return;
    }

    setBusy(true);
    try {
      const activeSession = session ?? (await ensureLiveSession());
      setBusyLabel('Testing stolen hot key ($5)…');
      const retry = await client.retryStolenKeySpend(activeSession, '5');
      setRunState((prev) => ({
        ...prev,
        step: 3,
        proofs: mergeProof(
          prev.proofs,
          proofFromTx(
            'retryRevoked',
            'Stolen key retried',
            'Vault rejected revoked hot key',
            retry,
            activeSession.explorerBaseUrl,
            '5',
          ),
        ),
      }));
      await refreshLiveBalances(activeSession);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setBusyLabel(null);
    }
  }, [mode, session, ensureLiveSession, client, refreshLiveBalances]);

  const handleReset = useCallback(async () => {
    setError(null);
    if (mode === 'replay') {
      setRunState(buildReplayInitialState());
      return;
    }
    setBusy(true);
    setBusyLabel('Provisioning fresh Testnet session…');
    try {
      const fresh = await client.provisionDemoSession();
      setSession(fresh);
      setRunState(buildLiveInitialState(fresh));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setBusyLabel(null);
    }
  }, [mode, client]);

  const proofsForTab = useMemo(() => {
    if (mode === 'replay' && runState.proofs.length <= 1) {
      return buildReplayProofsList();
    }
    return runState.proofs;
  }, [mode, runState.proofs]);

  const tabTransition = prefersReducedMotion
    ? { initial: { opacity: 1 }, animate: { opacity: 1 }, exit: { opacity: 1 } }
    : {
        initial: { opacity: 0, rotateX: 9, y: 18, scale: 0.97 },
        animate: { opacity: 1, rotateX: 0, y: 0, scale: 1 },
        exit: { opacity: 0, rotateX: -9, y: -14, scale: 0.95 },
      };

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#EEF3F8] text-[#0E1B33]">
      <div aria-hidden="true" className="mesh-bg pointer-events-none fixed inset-0 z-0" />
      <div aria-hidden="true" className="grain-overlay pointer-events-none fixed inset-0 z-0" />

      <header className="print-hide relative z-20 shrink-0 border-b border-[#0E1B33]/10 bg-[#EEF3F8]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6 lg:flex-nowrap lg:py-2.5">
          <button
            type="button"
            onClick={() => selectTab('overview')}
            className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A]"
          >
            <span
              aria-hidden="true"
              className="relative flex h-8 w-8 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-white shadow-[0_3px_0_#0E1B33]"
            >
              <svg width="20" height="22" viewBox="0 0 20 22">
                <path d="M10 1 L10 10" stroke="#FF5A47" strokeWidth="3.2" strokeLinecap="round" />
                <path d="M10 1 L10 10" stroke="#0E1B33" strokeWidth="1.2" strokeDasharray="2 2" />
                <rect x="6.5" y="9" width="7" height="3" rx="1.5" fill="#FFCC66" stroke="#0E1B33" strokeWidth="1.4" />
                <path
                  d="M5.5 12 Q10 10.5 14.5 12 L15.5 19.5 Q10 21 4.5 19.5 Z"
                  fill="#FF5A47"
                  stroke="#0E1B33"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="font-display text-lg font-extrabold tracking-tight text-[#0E1B33]">
              PullCord
            </span>
          </button>

          <div
            role="tablist"
            aria-label="PullCord sections"
            onKeyDown={handleTabKeyDown}
            className="no-scrollbar isolate order-3 flex w-full items-center gap-1 overflow-x-auto pb-0.5 sm:justify-center lg:order-2 lg:w-auto lg:pb-0"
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
                  className={`relative z-0 shrink-0 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] sm:px-3.5 sm:text-[13px] ${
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

          <div className="order-2 flex shrink-0 items-center gap-2 lg:order-3">
            <span
              className={`inline-flex items-center whitespace-nowrap rounded-full border-2 border-[#0E1B33] px-2.5 py-0.5 text-[11px] font-bold shadow-[0_2px_0_#0E1B33] ${
                mode === 'live' ? 'bg-[#10B5A0] text-white' : 'bg-[#FFCC66] text-[#0E1B33]'
              }`}
            >
              {!healthChecked
                ? 'Checking network…'
                : mode === 'live'
                  ? `Live Testnet · Protocol ${protocolVersion}`
                  : 'Verified Replay'}
            </span>
            <span className="hidden whitespace-nowrap rounded-full border border-[#0E1B33]/35 bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-[#0E1B33]/75 sm:inline-flex">
              demo keys
            </span>
          </div>
        </div>
      </header>

      <main className="scene-perspective relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden">
        <AnimatePresence mode="wait">
          <motion.section
            key={activeTab}
            id={`panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`tab-${activeTab}`}
            initial={tabTransition.initial}
            animate={tabTransition.animate}
            exit={tabTransition.exit}
            transition={{ duration: prefersReducedMotion ? 0 : 0.42, ease: [0.16, 1, 0.3, 1] }}
            className="preserve-3d flex min-h-full w-full flex-col"
          >
            {activeTab === 'overview' && (
              <OverviewTab isActive={docVisible && activeTab === 'overview'} onTryIt={() => selectTab('try-it')} />
            )}
            {activeTab === 'try-it' && (
              <TryItTab
                isActive={docVisible && activeTab === 'try-it'}
                mode={mode}
                runState={runState}
                busy={busy}
                busyLabel={busyLabel}
                error={error}
                onDismissError={() => setError(null)}
                onStepOne={handleStepOne}
                onStepTwo={handleStepTwo}
                onStepThree={handleStepThree}
                onReset={handleReset}
              />
            )}
            {activeTab === 'how-it-works' && (
              <HowItWorksTab isActive={docVisible && activeTab === 'how-it-works'} />
            )}
            {activeTab === 'proofs' && (
              <ProofsTab
                isActive={docVisible && activeTab === 'proofs'}
                proofs={proofsForTab}
                rescueFingerprint={runState.rescueFingerprint}
                vaultContractId={runState.vaultContractId}
                mode={mode}
              />
            )}
            {activeTab === 'why-it-matters' && (
              <WhyItMattersTab isActive={docVisible && activeTab === 'why-it-matters'} />
            )}
          </motion.section>
        </AnimatePresence>
      </main>

      <footer className="print-hide relative z-20 shrink-0 border-t border-[#0E1B33]/10 bg-[#EEF3F8]/90 px-4 py-2 text-center text-[11px] leading-snug text-[#0E1B33]/65 backdrop-blur-sm sm:px-14">
        Stellar Testnet · tUSDC is a demo token · throwaway demo keys run in your browser · fee envelope sponsored with Ed25519 under Protocol 30; rescue auth verifies native ML-DSA-65 inside Soroban.
      </footer>
    </div>
  );
}
