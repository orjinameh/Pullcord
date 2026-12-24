'use client';

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useReducedMotionSafe } from '@/lib/use-reduced-motion-safe';
import { X, AlertCircle, ExternalLink, RotateCcw, Wallet } from 'lucide-react';
import {
  connectWallet,
  detectFreighter,
  formatWalletError,
  isMobileDevice,
  type ConnectedWallet,
  type WalletKind,
} from '@/lib/wallet';
import { FriendbotFundingCard } from '@/components/protect/FriendbotFundingCard';
import {
  checkTestnetAccountExists,
  type FriendbotFundingResult,
} from '@/lib/protect-client';

interface WalletModalProps {
  open: boolean;
  onClose: () => void;
  onConnected: (wallet: ConnectedWallet) => void;
  onGoToDemo: () => void;
}

const emptySubscribe = () => () => {};

export function WalletModal({
  open,
  onClose,
  onConnected,
  onGoToDemo,
}: WalletModalProps) {
  const prefersReducedMotion = useReducedMotionSafe();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const isMobile = useSyncExternalStore(
    emptySubscribe,
    () => isMobileDevice(),
    () => false,
  );
  const [freighterAvailable, setFreighterAvailable] = useState<boolean | null>(null);
  const [connecting, setConnecting] = useState<WalletKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastAttempt, setLastAttempt] = useState<WalletKind | null>(null);
  const [pendingWallet, setPendingWallet] = useState<ConnectedWallet | null>(null);
  const [fundedResult, setFundedResult] = useState<
    Extract<FriendbotFundingResult, { ok: true }> | null
  >(null);

  const handleClose = useCallback(() => {
    setError(null);
    setConnecting(null);
    setPendingWallet(null);
    setFundedResult(null);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    let active = true;
    detectFreighter().then((avail) => {
      if (active) setFreighterAvailable(avail);
    });

    const focusTimer = window.setTimeout(() => {
      const firstFocusable = dialogRef.current?.querySelector<HTMLElement>(
        'button:not([disabled]), a[href]',
      );
      firstFocusable?.focus();
    }, 40);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, isMobile, handleClose]);

  const handleSelect = async (kind: WalletKind) => {
    setError(null);
    setLastAttempt(kind);
    setConnecting(kind);
    try {
      const wallet = await connectWallet(kind);
      const status = await checkTestnetAccountExists(wallet.address);
      if (status === 'unfunded') {
        setPendingWallet(wallet);
        setFundedResult(null);
        return;
      }
      onConnected(wallet);
      handleClose();
    } catch (err) {
      setError(formatWalletError(err));
    } finally {
      setConnecting(null);
    }
  };

  const handleFinishPending = () => {
    if (!pendingWallet) return;
    onConnected(pendingWallet);
    handleClose();
  };

  const renderFreighterCard = () => {
    // Phones and tablets rarely run extensions, but allow Freighter wherever it is detected.
    const unsupported = isMobile && freighterAvailable !== true;
    const disabled = unsupported || connecting !== null;
    const needsInstall = !isMobile && freighterAvailable === false;

    return (
      <div
        key="freighter"
        className={`rounded-2xl border-2 border-[#0E1B33] p-4 transition-transform duration-200 ${
          unsupported
            ? 'bg-[#DCE5F0]/60 opacity-65'
            : 'bg-white shadow-[0_4px_0_#0E1B33] hover:-translate-y-0.5 hover:rotate-[0.6deg]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#3B4B7A] text-white shadow-[0_2px_0_#0E1B33]">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-base font-extrabold text-[#0E1B33]">
                Freighter
              </div>
              <p className="text-xs text-[#0E1B33]/70">
                {unsupported
                  ? 'Desktop browser extension. On phones and tablets, use Albedo.'
                  : needsInstall
                    ? 'Extension not detected in this browser'
                    : 'Browser extension · Stellar Testnet'}
              </p>
            </div>
          </div>

          {needsInstall ? (
            <a
              href="https://www.freighter.app/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1 rounded-xl border-2 border-[#0E1B33] bg-[#FFCC66] px-3 py-2 text-xs font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-[#FFD885] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] sm:min-h-[36px] sm:w-auto sm:py-1.5"
            >
              Install Freighter
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          ) : (
            <button
              type="button"
              disabled={disabled}
              onClick={() => handleSelect('freighter')}
              className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#0E1B33] px-3.5 py-2 text-xs font-bold text-white shadow-[0_2px_0_rgba(14,27,51,0.35)] hover:bg-[#1E2F54] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] sm:min-h-[36px] sm:w-auto sm:py-1.5"
            >
              {connecting === 'freighter' ? 'Connecting…' : 'Connect'}
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderAlbedoCard = () => {
    const disabled = connecting !== null;
    return (
      <div
        key="albedo"
        className="rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_4px_0_#0E1B33] transition-transform duration-200 hover:-translate-y-0.5 hover:-rotate-[0.6deg]"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#10B5A0] text-white shadow-[0_2px_0_#0E1B33]">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-base font-extrabold text-[#0E1B33]">
                Albedo
              </div>
              <p className="text-xs text-[#0E1B33]/70">
                Web signer · works on mobile &amp; desktop (no install)
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => handleSelect('albedo')}
            className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#10B5A0] px-3.5 py-2 text-xs font-bold text-white shadow-[0_2px_0_#0E1B33] hover:bg-[#0D9D8A] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] sm:min-h-[36px] sm:w-auto sm:py-1.5"
          >
            {connecting === 'albedo' ? 'Opening…' : 'Connect'}
          </button>
        </div>
        <p className="mt-2.5 border-t border-[#0E1B33]/10 pt-2 text-[11px] leading-snug text-[#0E1B33]/65">
          Note: Albedo supports address connect and <span className="font-mono">albedo.tx</span>, but does not support <span className="font-mono">signAuthEntry</span> or SEP-43 <span className="font-mono">signMessage</span>.
        </p>
      </div>
    );
  };

  const orderedCards = isMobile
    ? [renderAlbedoCard(), renderFreighterCard()]
    : [renderFreighterCard(), renderAlbedoCard()];

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
            onClick={handleClose}
            aria-hidden="true"
            className="absolute inset-0 bg-[#0E1B33]/45 backdrop-blur-xs"
          />

          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="wallet-modal-title"
            aria-describedby="wallet-modal-desc"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 36 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 24 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 max-h-[92dvh] w-full overflow-y-auto overflow-x-hidden rounded-t-3xl rounded-b-none border-2 border-b-0 border-[#0E1B33] bg-[#EEF3F8] p-5 pb-[max(1.25rem,calc(env(safe-area-inset-bottom)+1rem))] shadow-[0_10px_0_#0E1B33] sm:max-w-md sm:rounded-3xl sm:border-b-2 sm:p-6 sm:pb-6"
          >
            <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[#0E1B33]/20 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="wallet-modal-title"
                  className="font-display text-2xl font-extrabold tracking-tight text-[#0E1B33]"
                >
                  Connect wallet
                </h2>
                <p id="wallet-modal-desc" className="mt-1 text-xs text-[#0E1B33]/70">
                  Stellar Testnet required. Only your wallet choice and public address are stored locally.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close wallet dialog"
                onClick={handleClose}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-white text-[#0E1B33] shadow-[0_2px_0_#0E1B33] hover:bg-[#DCE5F0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B4B7A] sm:h-9 sm:w-9"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border-2 border-[#0E1B33] bg-[#FFF0EE] p-3 text-xs text-[#0E1B33]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C93829]" aria-hidden="true" />
                <div className="flex-1">
                  <div className="font-bold text-[#C93829]">Connection failed</div>
                  <p className="mt-0.5 leading-snug text-[#0E1B33]/80">{error}</p>
                  {lastAttempt && (
                    <button
                      type="button"
                      onClick={() => handleSelect(lastAttempt)}
                      className="mt-2 inline-flex items-center gap-1 rounded-lg border border-[#0E1B33] bg-white px-2.5 py-1 font-bold text-[#0E1B33] hover:bg-[#EEF3F8]"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      Retry
                    </button>
                  )}
                </div>
              </div>
            )}

            {pendingWallet ? (
              <div className="mt-4 space-y-3">
                <FriendbotFundingCard
                  compact
                  address={pendingWallet.address}
                  onFunded={(res) => {
                    if (res) setFundedResult(res);
                  }}
                  onSkip={fundedResult ? undefined : handleFinishPending}
                  skipLabel="Continue anyway"
                />
                {fundedResult && (
                  <button
                    type="button"
                    onClick={handleFinishPending}
                    className="inline-flex w-full items-center justify-center rounded-xl border-2 border-[#0E1B33] bg-[#10B5A0] px-4 py-2 text-xs font-bold text-white shadow-[0_3px_0_#0E1B33] hover:bg-[#0D9D8A]"
                  >
                    Continue with funded wallet
                  </button>
                )}
              </div>
            ) : (
              <div className="mt-4 flex flex-col gap-3">{orderedCards}</div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#0E1B33]/12 pt-4 text-xs">
              <span className="text-[#0E1B33]/70">No wallet? The demo works without one.</span>
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  onGoToDemo();
                }}
                className="font-bold text-[#FF5A47] underline underline-offset-2 hover:text-[#C93829] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5A47]"
              >
                Open Demo
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
