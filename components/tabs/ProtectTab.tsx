'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Coins,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { VaultIllustration, type VaultLampStatus } from '@/components/illustrations';
import {
  ProtectDashboard,
  type DashboardTxEntry,
} from '@/components/protect/ProtectDashboard';
import { FriendbotFundingCard } from '@/components/protect/FriendbotFundingCard';
import {
  buildRescueKeyFile,
  downloadJsonFile,
  getSavedVaultsForWallet,
  saveDeviceKey,
  saveVaultForWallet,
  type SavedVaultMeta,
} from '@/lib/device-keys';
import { RecoverVaultCard } from '@/components/protect/RecoverVaultCard';
import {
  DEFAULT_EXPLORER_URL,
  buildAndSubmitDeposit,
  checkTestnetAccountExists,
  createUserVault,
  isAccountNotFoundError,
  type FriendbotFundingResult,
  type TestnetAccountStatus,
} from '@/lib/protect-client';
import type { PullCordClient } from '@/lib/pullcord';
import {
  explorerContractUrl,
  explorerTxUrl,
  formatTokenAmount,
  generateHotKeypair,
  generateRescueKeypair,
  parseTokenAmount,
} from '@/lib/pullcord/crypto';
import type { RescueKeypair, VaultState } from '@/lib/pullcord/types';
import { shortenAddress, type ConnectedWallet } from '@/lib/wallet';
import { solvePowChallenge } from '@/lib/pow-client';
import type { StoredReceipt } from '@/lib/receipts';

type ProtectStep = 'connect' | 'create' | 'deposit' | 'dashboard';

interface ProtectTabProps {
  isActive: boolean;
  mode: 'live' | 'replay';
  sponsorLow: boolean;
  client: PullCordClient;
  wallet: ConnectedWallet | null;
  onOpenConnect: () => void;
  onWatchDemo: () => void;
  onReceipt: (receipt: StoredReceipt) => void;
  onActiveVaultChange: (info: { vaultId: string; rescueFingerprint: string } | null) => void;
  /** True while a rescue key exists only in memory. */
  onUnsavedRescueChange: (unsaved: boolean) => void;
}

interface FaucetResult {
  ok: boolean;
  txHash?: string;
  explorerUrl?: string;
  amount?: string;
  message?: string;
  errorMessage?: string;
}

interface PendingRescueBackup {
  vault: SavedVaultMeta;
  rescue: RescueKeypair;
  deployTxHash: string | null;
  initTxHash: string | null;
}

const STEPS: Array<{ id: ProtectStep; label: string }> = [
  { id: 'connect', label: 'Connect' },
  { id: 'create', label: 'Create' },
  { id: 'deposit', label: 'Deposit' },
  { id: 'dashboard', label: 'Dashboard' },
];

export function ProtectTab({
  isActive,
  mode,
  sponsorLow,
  client,
  wallet,
  onOpenConnect,
  onWatchDemo,
  onReceipt,
  onActiveVaultChange,
  onUnsavedRescueChange,
}: ProtectTabProps) {
  const [step, setStep] = useState<ProtectStep>(wallet ? 'create' : 'connect');
  const [savedVaults, setSavedVaults] = useState<SavedVaultMeta[]>([]);
  const [activeVault, setActiveVault] = useState<SavedVaultMeta | null>(null);
  const [dashboardLiveState, setDashboardLiveState] = useState<VaultState | null>(null);
  const [txEntries, setTxEntries] = useState<DashboardTxEntry[]>([]);

  // Create vault form state
  const [fastCap, setFastCap] = useState('50');
  const [dailyCap, setDailyCap] = useState('200');
  const [delaySecs, setDelaySecs] = useState('3600');
  const [allowlistText, setAllowlistText] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [createStatusLabel, setCreateStatusLabel] = useState('Creating your vault on Testnet…');
  const [createError, setCreateError] = useState<string | null>(null);

  // Mandatory rescue backup gate (private key kept ONLY in React state until dismissed)
  const [pendingRescue, setPendingRescue] = useState<PendingRescueBackup | null>(null);
  const [rescueDownloaded, setRescueDownloaded] = useState(false);
  const [rescueSavedChecked, setRescueSavedChecked] = useState(false);
  const [fpCopied, setFpCopied] = useState(false);

  // Deposit + faucet + Testnet account activation state
  const [accountStatus, setAccountStatus] = useState<'idle' | 'checking' | TestnetAccountStatus>('idle');
  const [friendbotDoneNotice, setFriendbotDoneNotice] = useState<
    Extract<FriendbotFundingResult, { ok: true }> | null
  >(null);
  const [faucetBusy, setFaucetBusy] = useState(false);
  const [faucetLabel, setFaucetLabel] = useState('Minting…');
  const [faucetResult, setFaucetResult] = useState<FaucetResult | null>(null);
  const [depositAmount, setDepositAmount] = useState('100');
  const [depositBusy, setDepositBusy] = useState(false);
  const [depositError, setDepositError] = useState<string | null>(null);
  const [depositTx, setDepositTx] = useState<{ txHash: string; explorerUrl: string; amount: string } | null>(null);

  // Read-only vault monitor state
  const [lookupInput, setLookupInput] = useState('');
  const [watchedVaultId, setWatchedVaultId] = useState<string | null>(null);
  const [vaultState, setVaultState] = useState<VaultState | null>(null);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultLoading, setVaultLoading] = useState(false);

  // Leaving the page or this tab now would destroy the only copy of the rescue key.
  const rescueUnsaved = createBusy || Boolean(pendingRescue);
  useEffect(() => {
    onUnsavedRescueChange(rescueUnsaved);
    if (!rescueUnsaved) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      onUnsavedRescueChange(false);
    };
  }, [rescueUnsaved, onUnsavedRescueChange]);

  // Sync saved vaults and check if Testnet account exists whenever wallet changes
  useEffect(() => {
    let active = true;
    const rafId = window.requestAnimationFrame(() => {
      setFriendbotDoneNotice(null);
      if (!wallet) {
        setSavedVaults([]);
        setActiveVault(null);
        setPendingRescue(null);
        setDashboardLiveState(null);
        setAccountStatus('idle');
        setStep('connect');
        return;
      }
      setAccountStatus('checking');
      const list = getSavedVaultsForWallet(wallet.address);
      setSavedVaults(list);
      if (list.length > 0) {
        setActiveVault((prev) => prev ?? list[0]);
        setStep((prev) => (prev === 'deposit' ? prev : 'dashboard'));
      } else {
        setStep((prev) => (prev === 'connect' ? 'create' : prev));
      }
      void checkTestnetAccountExists(wallet.address).then((status) => {
        if (!active) return;
        setAccountStatus(status);
      });
    });
    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
    };
  }, [wallet]);

  // Report active Protect vault ID & on-chain rescue public key fingerprint for the Proofs Rescue Card
  useEffect(() => {
    if (activeVault) {
      const fingerprint =
        dashboardLiveState?.status.rescuePubkeyHash || activeVault.rescueFingerprint;
      onActiveVaultChange({ vaultId: activeVault.vaultId, rescueFingerprint: fingerprint });
    } else if (watchedVaultId && vaultState?.status.rescuePubkeyHash) {
      onActiveVaultChange({
        vaultId: watchedVaultId,
        rescueFingerprint: vaultState.status.rescuePubkeyHash,
      });
    } else {
      onActiveVaultChange(null);
    }
  }, [activeVault, dashboardLiveState, watchedVaultId, vaultState, onActiveVaultChange]);

  const fetchWatchedVault = useCallback(
    async (contractId: string) => {
      setVaultLoading(true);
      setVaultError(null);
      try {
        const addresses = wallet ? [contractId, wallet.address] : [contractId];
        const state = await client.getLiveState(contractId, addresses);
        setVaultState(state);
      } catch (err) {
        setVaultError(err instanceof Error ? err.message : String(err));
      } finally {
        setVaultLoading(false);
      }
    },
    [client, wallet],
  );

  useEffect(() => {
    if (!watchedVaultId || !isActive) return;
    const id = window.setInterval(() => {
      void fetchWatchedVault(watchedVaultId);
    }, 5000);
    return () => window.clearInterval(id);
  }, [watchedVaultId, isActive, fetchWatchedVault]);

  const handleOpenVault = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = lookupInput.trim();
    if (!/^C[A-Z2-7]{55}$/.test(clean)) {
      setVaultError('Enter a valid Stellar contract ID starting with C (56 characters).');
      return;
    }
    setWatchedVaultId(clean);
    void fetchWatchedVault(clean);
  };

  const handleCreateVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet || mode !== 'live') return;
    setCreateError(null);

    let fastRaw: bigint;
    let dailyRaw: bigint;
    try {
      fastRaw = parseTokenAmount(fastCap.trim(), 7);
      dailyRaw = parseTokenAmount(dailyCap.trim(), 7);
    } catch {
      setCreateError('Enter valid numeric token amounts.');
      return;
    }
    if (fastRaw < BigInt(0)) {
      setCreateError('Fast lane cap cannot be negative.');
      return;
    }
    if (dailyRaw < fastRaw) {
      setCreateError('Daily limit must be greater than or equal to the fast lane cap.');
      return;
    }
    const delayNum = Math.floor(Number(delaySecs));
    if (!Number.isFinite(delayNum) || delayNum < 10) {
      setCreateError('Hold time must be at least 10 seconds.');
      return;
    }
    const allowlist = allowlistText
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const addr of allowlist) {
      if (!/^[GC][A-Z2-7]{55}$/.test(addr)) {
        setCreateError(`Invalid allowlist address: ${addr}`);
        return;
      }
    }

    setCreateBusy(true);
    setCreateStatusLabel('Securing request…');
    try {
      // Both keys are generated locally in the browser. Private keys never leave this device.
      const hot = generateHotKeypair();
      const rescue = generateRescueKeypair();

      const res = await createUserVault({
        ownerAddress: wallet.address,
        hotPublicKey: hot.publicKey,
        rescuePublicKey: rescue.publicKey,
        fastCap: fastCap.trim(),
        dailyCap: dailyCap.trim(),
        delaySecs: delayNum,
        allowlist,
        onStatus: (msg) => setCreateStatusLabel(msg),
      });

      const meta: SavedVaultMeta = {
        vaultId: res.vaultId,
        tokenId: res.tokenId,
        relayToken: res.relayToken,
        ownerAddress: wallet.address,
        rescueFingerprint: res.rescueFingerprint,
        fastCap: res.config.fastCap,
        dailyCap: res.config.dailyCap,
        delaySecs: res.config.delaySecs,
        allowlist: res.config.allowlist,
        deployTxHash: res.txHashes.deploy,
        initTxHash: res.txHashes.init,
        createdAt: res.createdAt,
      };

      // Persist ONLY the device hot key in IndexedDB, never the rescue private key.
      await saveDeviceKey(meta.vaultId, hot);
      saveVaultForWallet(wallet.address, meta);
      setSavedVaults(getSavedVaultsForWallet(wallet.address));
      setActiveVault(meta);

      const initialEntries: DashboardTxEntry[] = [];
      const createdAt = res.createdAt || new Date().toISOString();
      if (res.txHashes.deploy) {
        const deployUrl =
          res.explorerUrls.deploy || explorerTxUrl(DEFAULT_EXPLORER_URL, res.txHashes.deploy);
        initialEntries.push({
          id: res.txHashes.deploy,
          label: 'Vault deployed',
          txHash: res.txHashes.deploy,
          explorerUrl: deployUrl,
        });
        onReceipt({
          id: `protect:${res.txHashes.deploy}`,
          source: 'protect',
          vaultId: meta.vaultId,
          title: 'Vault deployed',
          subtitle: 'New PullCord vault contract created',
          status: 'confirmed',
          txHash: res.txHashes.deploy,
          explorerUrl: deployUrl,
          timestamp: createdAt,
        });
      }
      if (res.txHashes.init) {
        const initUrl =
          res.explorerUrls.init || explorerTxUrl(DEFAULT_EXPLORER_URL, res.txHashes.init);
        initialEntries.push({
          id: res.txHashes.init,
          label: 'Vault rules activated',
          txHash: res.txHashes.init,
          explorerUrl: initUrl,
        });
        onReceipt({
          id: `protect:${res.txHashes.init}`,
          source: 'protect',
          vaultId: meta.vaultId,
          title: 'Vault initialized',
          subtitle: `Fast cap ${meta.fastCap} · Daily ${meta.dailyCap} · Hold ${meta.delaySecs}s`,
          status: 'confirmed',
          txHash: res.txHashes.init,
          explorerUrl: initUrl,
          timestamp: createdAt,
        });
      }
      setTxEntries(initialEntries);
      setRescueDownloaded(false);
      setRescueSavedChecked(false);
      setPendingRescue({
        vault: meta,
        rescue,
        deployTxHash: res.txHashes.deploy,
        initTxHash: res.txHashes.init,
      });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create your vault.');
    } finally {
      setCreateBusy(false);
    }
  };

  const handleDownloadRescueKey = () => {
    if (!pendingRescue) return;
    const payload = buildRescueKeyFile(pendingRescue.vault.vaultId, pendingRescue.rescue);
    downloadJsonFile(
      `pullcord-rescue-key-${pendingRescue.vault.vaultId.slice(0, 8)}.json`,
      payload,
    );
    setRescueDownloaded(true);
  };

  const handleConfirmRescueSaved = () => {
    if (!rescueSavedChecked || !pendingRescue) return;
    // Purge the rescue private key from memory as soon as the user confirms backup.
    setPendingRescue(null);
    setRescueSavedChecked(false);
    setRescueDownloaded(false);
    setStep('deposit');
  };

  const handleGetTestUsdc = async () => {
    if (!wallet || mode !== 'live' || sponsorLow) return;
    setFaucetBusy(true);
    setFaucetLabel('Securing request…');
    setFaucetResult(null);
    try {
      const pow = await solvePowChallenge();
      setFaucetLabel('Minting…');
      const res = await fetch('/api/faucet/mint', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ address: wallet.address, pow }),
      });
      const data = (await res.json()) as FaucetResult;
      setFaucetResult(data);
    } catch (err) {
      setFaucetResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Faucet request failed.',
      });
    } finally {
      setFaucetBusy(false);
    }
  };

  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet || !activeVault) return;
    setDepositBusy(true);
    setDepositError(null);
    setDepositTx(null);
    try {
      const proof = await buildAndSubmitDeposit({
        wallet,
        tokenId: activeVault.tokenId,
        vaultId: activeVault.vaultId,
        amount: depositAmount.trim(),
      });
      if (!proof.ok || !proof.txHash) {
        throw new Error(proof.errorMessage || 'Deposit failed on Testnet.');
      }
      const url = proof.explorerUrl || explorerTxUrl(DEFAULT_EXPLORER_URL, proof.txHash);
      const amt = depositAmount.trim();
      setDepositTx({ txHash: proof.txHash, explorerUrl: url, amount: amt });
      setTxEntries((prev) => [
        {
          id: proof.txHash as string,
          label: `Deposited ${amt} tUSDC`,
          txHash: proof.txHash as string,
          explorerUrl: url,
        },
        ...prev,
      ]);
      onReceipt({
        id: `protect:${proof.txHash}`,
        source: 'protect',
        vaultId: activeVault.vaultId,
        title: 'Vault deposit',
        subtitle: `From ${shortenAddress(wallet.address)}`,
        amountFormatted: amt,
        status: 'confirmed',
        txHash: proof.txHash,
        ledger: proof.ledger ?? null,
        explorerUrl: url,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      if (isAccountNotFoundError(err)) {
        setAccountStatus('unfunded');
        setDepositError(null);
      } else {
        const message = err instanceof Error ? err.message : 'Could not complete deposit.';
        // Token error #4 is InsufficientBalance.
        setDepositError(
          message.includes('Error(Contract, #4)')
            ? 'Not enough tUSDC in your wallet. Tap Get test tUSDC first, or enter a smaller amount.'
            : message,
        );
      }
    } finally {
      setDepositBusy(false);
    }
  };

  const selectExistingSavedVault = (vault: SavedVaultMeta) => {
    setActiveVault(vault);
    setDashboardLiveState(null);
    const entries: DashboardTxEntry[] = [];
    if (vault.deployTxHash) {
      entries.push({
        id: vault.deployTxHash,
        label: 'Vault deployed',
        txHash: vault.deployTxHash,
        explorerUrl: explorerTxUrl(DEFAULT_EXPLORER_URL, vault.deployTxHash),
      });
    }
    if (vault.initTxHash) {
      entries.push({
        id: vault.initTxHash,
        label: 'Vault rules activated',
        txHash: vault.initTxHash,
        explorerUrl: explorerTxUrl(DEFAULT_EXPLORER_URL, vault.initTxHash),
      });
    }
    setTxEntries(entries);
    setStep('dashboard');
  };

  const watchedBalanceRaw =
    watchedVaultId && vaultState ? vaultState.balances[watchedVaultId] ?? '0' : '0';
  const walletWatchedBalanceRaw =
    wallet && vaultState ? vaultState.balances[wallet.address] ?? '0' : null;

  const sceneFrozen = Boolean(dashboardLiveState?.status.frozen || vaultState?.status.frozen);
  const sceneHasPending = Boolean(
    dashboardLiveState?.pending.some((p) => !p.cancelled && !p.settled) ||
      vaultState?.pending.some((p) => !p.cancelled && !p.settled),
  );
  const vaultLamp: VaultLampStatus = sceneFrozen
    ? 'frozen'
    : sceneHasPending || pendingRescue
      ? 'holding'
      : step === 'dashboard' || (step === 'deposit' && depositTx)
        ? 'protected'
        : 'empty';
  const vaultDialAngle = sceneFrozen ? 135 : sceneHasPending ? 60 : step === 'dashboard' ? 20 : 0;
  const sceneTitle = sceneFrozen
    ? 'Vault frozen'
    : pendingRescue
      ? 'Save rescue key'
      : step === 'connect'
        ? 'Awaiting wallet'
        : step === 'create'
          ? 'Configure vault'
          : step === 'deposit'
            ? depositTx
              ? 'Vault funded'
              : 'Ready for deposit'
            : 'Vault protected';

  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-start gap-5 px-4 pt-5 pb-8 sm:gap-6 sm:px-6 lg:my-auto lg:grid-cols-12 lg:gap-8 lg:py-6">
      <div className="min-w-0 space-y-4 lg:col-span-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-[#0E1B33] sm:text-4xl">
              Protect your funds
            </h1>
            <p className="mt-1 text-sm text-[#0E1B33]/72">
              Create your own Stellar Testnet vault with fast spends, a holding lane, and a post-quantum emergency cord.
            </p>
          </div>
          {wallet && savedVaults.length > 0 && !pendingRescue && (
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setStep('create');
              }}
              className="min-h-[44px] rounded-xl border-2 border-[#0E1B33] bg-white px-3.5 py-1.5 text-xs font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-[#FFCC66] sm:min-h-[34px] sm:py-1"
            >
              + New vault
            </button>
          )}
        </div>

        {/* Mobile/tablet front-view Vault scene above the stepper */}
        <div className="flex w-full flex-col items-center justify-center gap-1.5 py-2 lg:hidden">
          <div className={isActive ? 'anim-bob-slow' : ''}>
            <VaultIllustration
              status={vaultLamp}
              dialAngle={vaultDialAngle}
              size={148}
              label={`PullCord vault status: ${sceneTitle}`}
            />
          </div>
          <span className="font-display text-sm font-bold text-[#0E1B33]">{sceneTitle}</span>
          {activeVault && (
            <span className="font-mono text-[11px] text-[#0E1B33]/65">
              {shortenAddress(activeVault.vaultId, 6, 4)}
            </span>
          )}
        </div>

        {/* Stepper */}
        <nav aria-label="Vault setup steps" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {STEPS.map((s, idx) => {
            const currentIdx = STEPS.findIndex((item) => item.id === step);
            const isCurrent = s.id === step;
            const isDone = idx < currentIdx;
            const canClick =
              !pendingRescue &&
              ((s.id === 'connect' && !wallet) ||
                (s.id === 'create' && Boolean(wallet)) ||
                ((s.id === 'deposit' || s.id === 'dashboard') && Boolean(activeVault)));
            return (
              <button
                key={s.id}
                type="button"
                disabled={!canClick}
                onClick={() => {
                  if (canClick) setStep(s.id);
                }}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] px-2.5 py-1.5 text-xs font-bold transition-colors sm:min-h-[38px] ${
                  isCurrent
                    ? 'bg-[#0E1B33] text-white shadow-[0_2px_0_rgba(14,27,51,0.35)]'
                    : isDone
                      ? 'bg-[#E8FAF7] text-[#0A7C6E]'
                      : 'bg-white text-[#0E1B33]/55'
                } ${canClick && !isCurrent ? 'cursor-pointer hover:bg-[#DCE5F0]' : 'cursor-default'}`}
              >
                <span className="font-mono text-[10px]">{idx + 1}</span>
                <span>{s.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Required Testnet & safety notice */}
        {(step !== 'dashboard' || mode === 'replay' || sponsorLow) && (
          <div className="flex flex-col gap-2 rounded-2xl border-2 border-[#0E1B33] bg-[#FFF4DC] px-4 py-2.5 text-[11px] font-medium text-[#0E1B33] shadow-[0_3px_0_#0E1B33]">
            {step !== 'dashboard' && (
              <div>
                <strong>Testnet only.</strong> Test tokens, no real value. PullCord protects funds you move into the vault. It does not protect your existing wallet. If you lose the rescue key, the vault can&apos;t be rescued.
              </div>
            )}
            {(mode === 'replay' || sponsorLow) && (
              <div className="border-t border-[#0E1B33]/15 pt-1.5 text-[#C93829]">
                {sponsorLow
                  ? 'The demo sponsor is temporarily low on test XLM. Creating new vaults and minting test tokens are paused right now.'
                  : 'Live Testnet sponsorship is currently unavailable. Creating new vaults and minting test tokens are paused right now.'}
              </div>
            )}
          </div>
        )}

        {/* Saved vaults quick switcher */}
        {wallet && savedVaults.length > 0 && !pendingRescue && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="font-bold text-[#0E1B33]/65">Your vaults:</span>
            {savedVaults.map((v) => (
              <button
                key={v.vaultId}
                type="button"
                onClick={() => selectExistingSavedVault(v)}
                className={`rounded-lg border-2 border-[#0E1B33] px-2 py-0.5 font-mono font-bold ${
                  activeVault?.vaultId === v.vaultId
                    ? 'bg-[#10B5A0] text-white'
                    : 'bg-white text-[#0E1B33] hover:bg-[#E8FAF7]'
                }`}
              >
                {shortenAddress(v.vaultId, 6, 4)}
              </button>
            ))}
          </div>
        )}

        {/* Unfunded Testnet account warning (shown before Create / Deposit) */}
        {wallet && accountStatus === 'unfunded' && !pendingRescue && (
          <FriendbotFundingCard
            address={wallet.address}
            onFunded={(res) => {
              setAccountStatus('funded');
              setDepositError(null);
              if (res) setFriendbotDoneNotice(res);
            }}
          />
        )}

        {wallet && accountStatus === 'funded' && friendbotDoneNotice && !pendingRescue && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-[#0E1B33] bg-[#E8FAF7] px-4 py-2.5 text-xs shadow-[0_3px_0_#0E1B33]"
          >
            <span className="font-bold text-[#0A7C6E]">{friendbotDoneNotice.message}</span>
            {friendbotDoneNotice.explorerUrl && (
              <a
                href={friendbotDoneNotice.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#3B4B7A] underline"
              >
                View Friendbot tx <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
          </div>
        )}

        {/* Active Step Card */}
        {step === 'connect' && (
          <div className="rounded-2xl border-2 border-[#0E1B33] bg-white p-5 shadow-[0_5px_0_#0E1B33]">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#3B4B7A] text-white shadow-[0_2px_0_#0E1B33]">
                <Wallet className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-[#0E1B33]">
                  Connect a wallet to create your vault
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#0E1B33]/70">
                  Albedo (mobile &amp; desktop) and Freighter (desktop) are supported on Stellar Testnet.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onOpenConnect}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#0E1B33] px-4 py-2 text-xs font-bold text-white shadow-[0_3px_0_rgba(14,27,51,0.35)] hover:bg-[#1E2F54]"
                  >
                    Connect wallet
                  </button>
                  <button
                    type="button"
                    onClick={onWatchDemo}
                    className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-bold text-[#FF5A47] underline underline-offset-2 hover:text-[#C93829]"
                  >
                    No wallet? Try the demo
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 'create' && wallet && !pendingRescue && (
          <form
            onSubmit={handleCreateVault}
            className="space-y-4 rounded-2xl border-2 border-[#0E1B33] bg-white p-5 shadow-[0_5px_0_#0E1B33]"
          >
            <div>
              <h2 className="font-display text-lg font-bold text-[#0E1B33]">
                Set your vault guardrails
              </h2>
              <p className="mt-0.5 text-xs text-[#0E1B33]/70">
                Your device key and post-quantum rescue key are generated right in this browser. Private keys are never sent to our server.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="vault-fast-cap" className="block text-[11px] font-bold text-[#0E1B33]/80">
                  Fast lane cap (tUSDC)
                </label>
                <input
                  id="vault-fast-cap"
                  type="text"
                  inputMode="decimal"
                  value={fastCap}
                  onChange={(e) => setFastCap(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3 py-2 font-mono text-base text-[#0E1B33] focus:outline-none focus:ring-2 focus:ring-[#3B4B7A] sm:min-h-[38px] sm:py-1.5 sm:text-sm"
                />
              </div>

              <div>
                <label htmlFor="vault-daily-cap" className="block text-[11px] font-bold text-[#0E1B33]/80">
                  Daily limit (tUSDC)
                </label>
                <input
                  id="vault-daily-cap"
                  type="text"
                  inputMode="decimal"
                  value={dailyCap}
                  onChange={(e) => setDailyCap(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3 py-2 font-mono text-base text-[#0E1B33] focus:outline-none focus:ring-2 focus:ring-[#3B4B7A] sm:min-h-[38px] sm:py-1.5 sm:text-sm"
                />
              </div>

              <div>
                <label htmlFor="vault-delay" className="block text-[11px] font-bold text-[#0E1B33]/80">
                  Hold time (seconds, min 10)
                </label>
                <input
                  id="vault-delay"
                  type="number"
                  min={10}
                  step={1}
                  value={delaySecs}
                  onChange={(e) => setDelaySecs(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3 py-2 font-mono text-base text-[#0E1B33] focus:outline-none focus:ring-2 focus:ring-[#3B4B7A] sm:min-h-[38px] sm:py-1.5 sm:text-sm"
                />
                <p className="mt-1 text-[10px] leading-snug text-[#0E1B33]/70">
                  3600 is 1 hour, your time to react. Use 60 only for a quick test.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="vault-allowlist" className="block text-[11px] font-bold text-[#0E1B33]/80">
                Optional allowlist addresses (comma or newline separated)
              </label>
              <textarea
                id="vault-allowlist"
                rows={2}
                value={allowlistText}
                onChange={(e) => setAllowlistText(e.target.value)}
                placeholder="Trusted addresses can get large amounts instantly, up to the daily cap"
                className="mt-1 min-h-[60px] w-full rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3 py-2 font-mono text-base text-[#0E1B33] placeholder:text-[#0E1B33]/40 focus:outline-none focus:ring-2 focus:ring-[#3B4B7A] sm:py-1.5 sm:text-sm"
              />
            </div>

            <div className="rounded-xl border border-[#0E1B33]/15 bg-[#EEF3F8] px-3 py-2 text-[11px] text-[#0E1B33]/75">
              <strong className="text-[#0E1B33]">Device key:</strong> This key lives in this browser. If this device is compromised, pull the cord.
            </div>

            {createError && (
              <div className="flex items-center gap-1.5 rounded-xl border border-[#C93829]/30 bg-[#FFF0EE] px-3 py-2 text-xs font-medium text-[#C93829]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {createError}
              </div>
            )}

            <button
              type="submit"
              disabled={mode !== 'live' || sponsorLow || createBusy}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#FF5A47] px-4 py-2.5 text-sm font-bold text-white shadow-[0_4px_0_#0E1B33] hover:bg-[#E84836] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {createBusy ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {createStatusLabel}
                </>
              ) : (
                <>
                  Create vault
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          </form>
        )}

        {/* Mandatory Save Rescue Key Screen */}
        {pendingRescue && (
          <div className="space-y-4 rounded-2xl border-2 border-[#0E1B33] bg-white p-5 shadow-[0_5px_0_#0E1B33]">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#FF5A47] text-white shadow-[0_2px_0_#0E1B33]">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display text-xl font-extrabold text-[#0E1B33]">
                  Save your rescue key
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#0E1B33]/75">
                  This is the only time we will show your post-quantum rescue key. We do not store it on our server or in this browser. If you lose it, the vault can&apos;t be rescued.
                </p>
              </div>
            </div>

            <div className="rounded-xl border-2 border-[#0E1B33] bg-[#FFF3D6] px-3 py-2.5 text-xs leading-relaxed text-[#0E1B33]">
              <p className="font-bold">Where to keep it</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>Move the file off this device, to a USB drive or an encrypted password manager.</li>
                <li>Keep a second copy somewhere else, in case one is lost.</li>
                <li>Never send it by email or chat, and never share it. Anyone who has this file can empty your vault.</li>
              </ul>
            </div>

            <div className="rounded-2xl border-2 border-[#0E1B33] bg-[#0E1B33] p-4 text-white shadow-[0_4px_0_#10B5A0]">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-[#10B5A0]">
                <span>PullCord Rescue Card</span>
                <span>ML-DSA-65</span>
              </div>
              <div className="mt-2 text-[11px] text-white/70">Vault contract</div>
              <div className="break-words font-mono text-xs font-bold [overflow-wrap:anywhere]">
                {pendingRescue.vault.vaultId}
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-[11px] text-white/70">SHA-256 fingerprint</span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(pendingRescue.rescue.fingerprint);
                      setFpCopied(true);
                      window.setTimeout(() => setFpCopied(false), 1600);
                    } catch {
                      setFpCopied(false);
                    }
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-white/15 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-white/25"
                >
                  {fpCopied ? <Check className="h-3 w-3 text-[#52D9C7]" aria-hidden="true" /> : <Copy className="h-3 w-3" aria-hidden="true" />}
                  {fpCopied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="mt-0.5 break-words font-mono text-[11px] text-[#FFCC66] [overflow-wrap:anywhere]">
                {pendingRescue.rescue.fingerprint}
              </div>
            </div>

            <div className="flex flex-wrap gap-3 text-[11px]">
              <a
                href={explorerContractUrl(DEFAULT_EXPLORER_URL, pendingRescue.vault.vaultId)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-mono font-bold text-[#3B4B7A] underline"
              >
                View vault <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              {pendingRescue.deployTxHash && (
                <a
                  href={explorerTxUrl(DEFAULT_EXPLORER_URL, pendingRescue.deployTxHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono font-bold text-[#3B4B7A] underline"
                >
                  Deploy tx <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
              {pendingRescue.initTxHash && (
                <a
                  href={explorerTxUrl(DEFAULT_EXPLORER_URL, pendingRescue.initTxHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono font-bold text-[#3B4B7A] underline"
                >
                  Setup tx <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>

            <button
              type="button"
              onClick={handleDownloadRescueKey}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#FFCC66] px-4 py-2.5 text-sm font-bold text-[#0E1B33] shadow-[0_3px_0_#0E1B33] hover:bg-[#FFD980]"
            >
              {rescueDownloaded ? <Check className="h-4 w-4" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
              {rescueDownloaded ? 'Rescue key downloaded (click to download again)' : 'Download rescue key file'}
            </button>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3 py-2.5 text-xs font-bold text-[#0E1B33]">
              <input
                type="checkbox"
                checked={rescueSavedChecked}
                onChange={(e) => setRescueSavedChecked(e.target.checked)}
                className="h-4 w-4 rounded border-[#0E1B33] accent-[#0E1B33]"
              />
              <span>I saved it somewhere safe outside this browser</span>
            </label>

            <button
              type="button"
              disabled={!rescueSavedChecked}
              onClick={handleConfirmRescueSaved}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#0E1B33] px-4 py-2.5 text-xs font-bold text-white shadow-[0_3px_0_rgba(14,27,51,0.35)] hover:bg-[#1E2F54] disabled:cursor-not-allowed disabled:opacity-45"
            >
              Continue to deposit
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {step === 'deposit' && wallet && activeVault && !pendingRescue && (
          <div className="space-y-4 rounded-2xl border-2 border-[#0E1B33] bg-white p-5 shadow-[0_5px_0_#0E1B33]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0E1B33]">
                  Fund your vault with test tUSDC
                </h2>
                <p className="mt-0.5 text-xs text-[#0E1B33]/70">
                  Approve a normal token transfer from your wallet to{' '}
                  <span className="font-mono font-bold text-[#0E1B33]">
                    {shortenAddress(activeVault.vaultId, 8, 6)}
                  </span>
                  .
                </p>
              </div>
              <button
                type="button"
                disabled={mode !== 'live' || sponsorLow || faucetBusy}
                onClick={handleGetTestUsdc}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-[#FFCC66] px-3 py-2 text-xs font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-[#FFD980] disabled:opacity-50 sm:min-h-[36px] sm:w-auto sm:py-1.5"
              >
                <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                {faucetBusy ? faucetLabel : 'Get test tUSDC'}
              </button>
            </div>

            {faucetResult && (
              <div
                role="status"
                className={`rounded-xl border-2 border-[#0E1B33] px-3.5 py-2 text-xs ${
                  faucetResult.ok ? 'bg-[#E8FAF7]' : 'bg-[#FFF0EE]'
                }`}
              >
                {faucetResult.ok ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#0A7C6E]">
                      Minted {faucetResult.amount} tUSDC to your Testnet wallet.
                    </span>
                    {faucetResult.txHash && (
                      <a
                        href={
                          faucetResult.explorerUrl ||
                          explorerTxUrl(DEFAULT_EXPLORER_URL, faucetResult.txHash)
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#3B4B7A] underline"
                      >
                        View tx <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                ) : (
                  <span className="text-[#C93829]">
                    {faucetResult.message || faucetResult.errorMessage || 'Faucet request failed.'}
                  </span>
                )}
              </div>
            )}

            <form onSubmit={handleDeposit} className="space-y-3">
              <div>
                <label htmlFor="deposit-amount" className="block text-[11px] font-bold text-[#0E1B33]/80">
                  Amount to move into your vault (tUSDC)
                </label>
                <input
                  id="deposit-amount"
                  type="text"
                  inputMode="decimal"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3 py-2 font-mono text-base font-bold text-[#0E1B33] focus:outline-none focus:ring-2 focus:ring-[#3B4B7A] sm:text-sm"
                />
              </div>

              {depositError && (
                <div className="flex items-center gap-1.5 rounded-xl border border-[#C93829]/30 bg-[#FFF0EE] px-3 py-2 text-xs font-medium text-[#C93829]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{depositError}</span>
                </div>
              )}

              {depositTx && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#E8FAF7] px-3.5 py-2.5 text-xs">
                  <span className="font-bold text-[#0A7C6E]">
                    Deposited {depositTx.amount} tUSDC into your vault.
                  </span>
                  <a
                    href={depositTx.explorerUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[#3B4B7A] underline"
                  >
                    View tx <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              )}

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
                <button
                  type="submit"
                  disabled={
                    depositBusy || accountStatus === 'unfunded' || accountStatus === 'checking'
                  }
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border-2 border-[#0E1B33] bg-[#10B5A0] px-4 py-2.5 text-xs font-bold text-white shadow-[0_3px_0_#0E1B33] hover:bg-[#0D9D8A] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {depositBusy
                    ? 'Approve in wallet & waiting…'
                    : accountStatus === 'checking'
                      ? 'Checking wallet…'
                      : accountStatus === 'unfunded'
                        ? 'Fund wallet with Friendbot first'
                        : `Deposit ${depositAmount || '0'} tUSDC`}
                </button>
                <button
                  type="button"
                  onClick={() => setStep('dashboard')}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-white px-4 py-2.5 text-xs font-bold text-[#0E1B33] shadow-[0_3px_0_#0E1B33] hover:bg-[#EEF3F8]"
                >
                  {depositTx ? 'Open dashboard' : 'Skip for now'}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </form>
          </div>
        )}

        {step === 'dashboard' && wallet && activeVault && !pendingRescue && (
          <ProtectDashboard
            isActive={isActive}
            client={client}
            vault={activeVault}
            walletAddress={wallet.address}
            initialTxEntries={txEntries}
            onGoDeposit={() => setStep('deposit')}
            onLiveStateChange={setDashboardLiveState}
            onReceipt={onReceipt}
          />
        )}

        {wallet && step === 'create' && !pendingRescue && (
          <RecoverVaultCard
            ownerAddress={wallet.address}
            onRecovered={(vault) => {
              saveVaultForWallet(wallet.address, vault);
              setSavedVaults(getSavedVaultsForWallet(wallet.address));
              selectExistingSavedVault(vault);
            }}
          />
        )}

        {/* Read-only live monitor (hidden on your own dashboard) */}
        {step !== 'dashboard' && (
          <div className="rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_4px_0_#0E1B33]">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0E1B33]">
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Open existing vault (read-only live monitor)
            </div>
            <form onSubmit={handleOpenVault} className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value)}
                placeholder="Paste PullCordVault contract ID (C...)"
                aria-label="PullCordVault contract ID"
                className="min-h-[44px] flex-1 rounded-xl border-2 border-[#0E1B33] bg-[#EEF3F8] px-3 py-2 font-mono text-base text-[#0E1B33] placeholder:text-[#0E1B33]/40 focus:outline-none focus:ring-2 focus:ring-[#3B4B7A] sm:min-h-[38px] sm:py-1.5 sm:text-sm"
              />
              <button
                type="submit"
                disabled={vaultLoading}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-[#3B4B7A] px-3.5 py-2 text-xs font-bold text-white shadow-[0_2px_0_#0E1B33] hover:bg-[#2E3C66] disabled:opacity-50 sm:min-h-[38px] sm:py-1.5"
              >
                {vaultLoading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                Load state
              </button>
            </form>
  
            {vaultError && (
              <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-[#C93829]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {vaultError}
              </div>
            )}
  
            {vaultState && watchedVaultId && (
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#0E1B33]/10 pt-3 text-xs sm:grid-cols-4">
                <div className="rounded-lg bg-[#EEF3F8] p-2">
                  <span className="block text-[10px] text-[#0E1B33]/60">Vault balance</span>
                  <span className="font-mono font-bold text-[#0E1B33]">
                    ${Number(formatTokenAmount(watchedBalanceRaw, 7)).toLocaleString('en-US')}
                  </span>
                </div>
                <div className="rounded-lg bg-[#EEF3F8] p-2">
                  <span className="block text-[10px] text-[#0E1B33]/60">Hot key</span>
                  <span className={`font-bold ${vaultState.status.frozen ? 'text-[#C93829]' : 'text-[#0A7C6E]'}`}>
                    {vaultState.status.frozen ? 'Frozen' : 'Active'}
                  </span>
                </div>
                <div className="rounded-lg bg-[#EEF3F8] p-2">
                  <span className="block text-[10px] text-[#0E1B33]/60">Pending tx</span>
                  <span className="font-mono font-bold text-[#0E1B33]">
                    {vaultState.pending.filter((p) => !p.cancelled && !p.settled).length}
                  </span>
                </div>
                <div className="rounded-lg bg-[#EEF3F8] p-2">
                  <span className="block text-[10px] text-[#0E1B33]/60">
                    {walletWatchedBalanceRaw !== null ? 'Your tUSDC' : 'Hold time'}
                  </span>
                  <span className="font-mono font-bold text-[#0E1B33]">
                    {walletWatchedBalanceRaw !== null
                      ? `$${Number(formatTokenAmount(walletWatchedBalanceRaw, 7)).toLocaleString('en-US')}`
                      : `${vaultState.status.delaySecs}s`}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Desktop front-view Vault scene */}
      <div className="hidden flex-col items-center justify-center gap-2.5 lg:sticky lg:top-24 lg:col-span-4 lg:flex">
        <div className="flex w-full flex-col items-center rounded-3xl border border-[#0E1B33]/10 bg-white/55 px-6 py-8 shadow-[0_4px_18px_rgba(14,27,51,0.05)]">
          <div className={isActive ? 'anim-bob-slow' : ''}>
            <VaultIllustration
              status={vaultLamp}
              dialAngle={vaultDialAngle}
              size={220}
              label={`PullCord vault status: ${sceneTitle}`}
            />
          </div>
          <span className="mt-3 font-display text-base font-extrabold text-[#0E1B33]">
            {sceneTitle}
          </span>
          {activeVault && (
            <span className="mt-0.5 font-mono text-[11px] text-[#0E1B33]/65">
              {shortenAddress(activeVault.vaultId, 6, 4)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
