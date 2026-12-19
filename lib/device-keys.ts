'use client';

import { computeRescueFingerprint, hexToBytes } from '@/lib/pullcord/crypto';
import type { HotKeypair, RescueKeypair } from '@/lib/pullcord/types';

export interface SavedVaultMeta {
  vaultId: string;
  tokenId: string;
  relayToken: string;
  ownerAddress: string;
  rescueFingerprint: string;
  fastCap: string;
  dailyCap: string;
  delaySecs: number;
  allowlist: string[];
  deployTxHash: string | null;
  initTxHash: string | null;
  createdAt: string;
}

export interface RescueKeyFileData {
  format: 'pullcord-rescue-key-v1';
  network: 'testnet';
  vaultId: string;
  algorithm: 'ml-dsa-65';
  context: 'pullcord:v1';
  publicKey: string;
  secretKey: string;
  fingerprint: string;
  createdAt: string;
}

export interface DeviceKeyFileData {
  format: 'pullcord-device-key-v1';
  network: 'testnet';
  vaultId: string;
  algorithm: 'ed25519';
  publicKey: string;
  secretKey: string;
  rawPublicKeyHex: string;
  exportedAt: string;
}

const VAULTS_STORAGE_KEY = 'pullcord:user-vaults:v1';
const IDB_NAME = 'pullcord-device-keys';
const IDB_STORE = 'hot-keys';
const IDB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser does not support local key storage.'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'vaultId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open local key storage.'));
  });
}

export async function saveDeviceKey(vaultId: string, hotKeypair: HotKeypair): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put({ vaultId, hotKeypair, savedAt: new Date().toISOString() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not save device key.'));
  });
  db.close();
}

export async function loadDeviceKey(vaultId: string): Promise<HotKeypair | null> {
  try {
    const db = await openDb();
    const record = await new Promise<{ vaultId: string; hotKeypair?: HotKeypair } | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(vaultId);
        req.onsuccess = () => resolve(req.result as { vaultId: string; hotKeypair?: HotKeypair } | undefined);
        req.onerror = () => reject(req.error ?? new Error('Could not read device key.'));
      },
    );
    db.close();
    return record?.hotKeypair ?? null;
  } catch {
    return null;
  }
}

export async function deleteDeviceKey(vaultId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(vaultId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Could not remove device key.'));
    });
    db.close();
  } catch {
    // ignore cleanup failures
  }
}

function readAllSavedVaults(): Record<string, SavedVaultMeta[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(VAULTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, SavedVaultMeta[]>;
  } catch {
    return {};
  }
}

export function getSavedVaultsForWallet(walletAddress: string): SavedVaultMeta[] {
  const all = readAllSavedVaults();
  const list = all[walletAddress];
  if (!Array.isArray(list)) return [];
  return list.filter(
    (v) =>
      v &&
      typeof v.vaultId === 'string' &&
      /^C[A-Z2-7]{55}$/.test(v.vaultId) &&
      typeof v.relayToken === 'string',
  );
}

export function saveVaultForWallet(walletAddress: string, meta: SavedVaultMeta): void {
  if (typeof window === 'undefined') return;
  try {
    const all = readAllSavedVaults();
    const existing = Array.isArray(all[walletAddress]) ? all[walletAddress] : [];
    const next = [meta, ...existing.filter((item) => item.vaultId !== meta.vaultId)].slice(0, 10);
    all[walletAddress] = next;
    window.localStorage.setItem(VAULTS_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

export function downloadJsonFile(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildRescueKeyFile(vaultId: string, rescue: RescueKeypair): RescueKeyFileData {
  return {
    format: 'pullcord-rescue-key-v1',
    network: 'testnet',
    vaultId,
    algorithm: 'ml-dsa-65',
    context: 'pullcord:v1',
    publicKey: rescue.publicKey,
    secretKey: rescue.secretKey,
    fingerprint: rescue.fingerprint,
    createdAt: new Date().toISOString(),
  };
}

export function buildDeviceKeyFile(vaultId: string, hot: HotKeypair): DeviceKeyFileData {
  return {
    format: 'pullcord-device-key-v1',
    network: 'testnet',
    vaultId,
    algorithm: 'ed25519',
    publicKey: hot.publicKey,
    secretKey: hot.secretKey,
    rawPublicKeyHex: hot.rawPublicKeyHex,
    exportedAt: new Date().toISOString(),
  };
}

export function parseRescueKeyFile(rawText: string, expectedVaultId?: string): RescueKeypair {
  let data: unknown;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error('This file is not a valid PullCord rescue key JSON file.');
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid rescue key file format.');
  }
  const obj = data as Partial<RescueKeyFileData>;
  if (obj.algorithm !== 'ml-dsa-65' || typeof obj.publicKey !== 'string' || typeof obj.secretKey !== 'string') {
    throw new Error('Rescue key file is missing required post-quantum key fields.');
  }
  if (expectedVaultId && obj.vaultId && obj.vaultId !== expectedVaultId) {
    throw new Error('This rescue key file belongs to a different vault.');
  }
  const pubBytes = hexToBytes(obj.publicKey);
  const secBytes = hexToBytes(obj.secretKey);
  if (pubBytes.length !== 1952 || secBytes.length !== 4032) {
    throw new Error('Rescue key file has invalid key lengths.');
  }
  const fingerprint = computeRescueFingerprint(pubBytes);
  if (obj.fingerprint && obj.fingerprint.toLowerCase() !== fingerprint.toLowerCase()) {
    throw new Error('Rescue key fingerprint does not match the public key in this file.');
  }
  return {
    algorithm: 'ml-dsa-65',
    publicKey: obj.publicKey.toLowerCase(),
    secretKey: obj.secretKey.toLowerCase(),
    seed: '',
    fingerprint,
  };
}

export function parseDeviceKeyFile(rawText: string, expectedVaultId?: string): HotKeypair {
  let data: unknown;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error('This file is not a valid PullCord device key JSON file.');
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid device key file format.');
  }
  const obj = data as Partial<DeviceKeyFileData>;
  if (
    obj.algorithm !== 'ed25519' ||
    typeof obj.publicKey !== 'string' ||
    typeof obj.secretKey !== 'string' ||
    typeof obj.rawPublicKeyHex !== 'string'
  ) {
    throw new Error('Device key file is missing required fields.');
  }
  if (expectedVaultId && obj.vaultId && obj.vaultId !== expectedVaultId) {
    throw new Error('This device key file belongs to a different vault.');
  }
  return {
    algorithm: 'ed25519',
    publicKey: obj.publicKey,
    secretKey: obj.secretKey,
    seedHex: '',
    rawPublicKeyHex: obj.rawPublicKeyHex,
  };
}
