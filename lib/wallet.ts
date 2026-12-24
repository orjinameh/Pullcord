'use client';

import { StellarWalletsKit } from '@creit.tech/stellar-wallets-kit/sdk';
import { Networks } from '@creit.tech/stellar-wallets-kit/types';
import { FreighterModule, FREIGHTER_ID } from '@creit.tech/stellar-wallets-kit/modules/freighter';
import { AlbedoModule, ALBEDO_ID } from '@creit.tech/stellar-wallets-kit/modules/albedo';

export type WalletKind = 'freighter' | 'albedo';

export interface ConnectedWallet {
  kind: WalletKind;
  address: string;
}

const STORAGE_KEY = 'pullcord:wallet:v1';
const TESTNET_PASSPHRASE =
  process.env.NEXT_PUBLIC_NETWORK_PASSPHRASE ?? 'Test SDF Network ; September 2015';

let initialized = false;
let freighterModule: FreighterModule | null = null;

function ensureKit() {
  if (typeof window === 'undefined') {
    throw new Error('Wallet kit can only run in the browser.');
  }
  if (!initialized) {
    freighterModule = new FreighterModule();
    StellarWalletsKit.init({
      network: Networks.TESTNET,
      modules: [freighterModule, new AlbedoModule()],
    });
    initialized = true;
  }
}

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return true;
  // iPadOS browsers identify themselves as a Mac; a touch screen gives them away.
  return /Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
}

export async function detectFreighter(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    ensureKit();
    if (!freighterModule) return false;
    return await freighterModule.isAvailable();
  } catch {
    return false;
  }
}

export async function connectWallet(kind: WalletKind): Promise<ConnectedWallet> {
  ensureKit();
  if (kind === 'freighter') {
    const available = await detectFreighter();
    if (!available) {
      throw new Error(
        'Freighter extension was not detected in this browser. Install Freighter to connect on desktop.',
      );
    }
    StellarWalletsKit.setWallet(FREIGHTER_ID);
    const { address } = await StellarWalletsKit.fetchAddress();
    const net = await StellarWalletsKit.getNetwork();
    if (
      net.networkPassphrase &&
      net.networkPassphrase !== TESTNET_PASSPHRASE &&
      net.network.toUpperCase() !== 'TESTNET'
    ) {
      throw new Error(
        `Switch Freighter to Stellar Testnet (currently on ${net.network || 'another network'}).`,
      );
    }
    const wallet: ConnectedWallet = { kind, address };
    persistWallet(wallet);
    return wallet;
  }

  StellarWalletsKit.setWallet(ALBEDO_ID);
  const { address } = await StellarWalletsKit.fetchAddress();
  const wallet: ConnectedWallet = { kind, address };
  persistWallet(wallet);
  return wallet;
}

export async function signWalletTransaction(
  kind: WalletKind,
  xdr: string,
  address: string,
): Promise<string> {
  ensureKit();
  if (kind === 'freighter') {
    const available = await detectFreighter();
    if (!available) {
      throw new Error('Freighter extension was not detected in this browser.');
    }
    StellarWalletsKit.setWallet(FREIGHTER_ID);
    const net = await StellarWalletsKit.getNetwork();
    if (
      net.networkPassphrase &&
      net.networkPassphrase !== TESTNET_PASSPHRASE &&
      net.network.toUpperCase() !== 'TESTNET'
    ) {
      throw new Error(
        `Switch Freighter to Stellar Testnet (currently on ${net.network || 'another network'}).`,
      );
    }
  } else {
    StellarWalletsKit.setWallet(ALBEDO_ID);
  }
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, {
    address,
    networkPassphrase: TESTNET_PASSPHRASE,
  });
  if (!signedTxXdr) {
    throw new Error('Your wallet did not return a signed transaction.');
  }
  return signedTxXdr;
}

export async function disconnectWallet(): Promise<void> {
  try {
    if (initialized) {
      await StellarWalletsKit.disconnect();
    }
  } catch {
    // Some modules (e.g. Albedo) are stateless
  }
  clearPersistedWallet();
}

export function persistWallet(wallet: ConnectedWallet): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(wallet));
  } catch {
    // ignore storage errors
  }
}

export function readPersistedWallet(): ConnectedWallet | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ConnectedWallet>;
    if (
      (parsed.kind === 'freighter' || parsed.kind === 'albedo') &&
      typeof parsed.address === 'string' &&
      /^G[A-Z2-7]{55}$/.test(parsed.address)
    ) {
      return { kind: parsed.kind, address: parsed.address };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearPersistedWallet(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function formatWalletError(err: unknown): string {
  if (!err) return 'Wallet request was cancelled or failed.';
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message;
  if (typeof err === 'object' && 'message' in err) {
    return String((err as { message?: unknown }).message);
  }
  return 'Could not connect wallet. Please try again.';
}

export function shortenAddress(addr: string, start = 5, end = 4): string {
  if (addr.length <= start + end + 3) return addr;
  return `${addr.slice(0, start)}…${addr.slice(-end)}`;
}
