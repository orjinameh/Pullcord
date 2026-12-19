import { sha256 } from '@noble/hashes/sha2.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { Address, Keypair } from '@stellar/stellar-sdk';
import type { DigestParams, HotKeypair, RescueKeypair } from './types';

export const MLDSA_CONTEXT = 'pullcord:v1';
const PREFIX = 'PULLCORD_V1:';
const ZERO = BigInt(0);
const ONE = BigInt(1);
const EIGHT = BigInt(8);
const TEN = BigInt(10);
const BYTE_MASK = BigInt(0xff);
const U64_MAX = (ONE << BigInt(64)) - ONE;
const I128_MOD = ONE << BigInt(128);

export function explorerTxUrl(baseUrl: string, txHash: string): string {
  return `${baseUrl.replace(/\/$/, '')}/tx/${txHash}`;
}

export function explorerContractUrl(baseUrl: string, contractId: string): string {
  return `${baseUrl.replace(/\/$/, '')}/contract/${contractId}`;
}

export function explorerAccountUrl(baseUrl: string, accountId: string): string {
  return `${baseUrl.replace(/\/$/, '')}/account/${accountId}`;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (clean.length % 2 !== 0) throw new Error('hex string must have even length');
  if (!/^[0-9a-fA-F]*$/.test(clean)) throw new Error('invalid hex string');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function utf8ToBytes(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function toBigInt(value: string | number | bigint): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      throw new Error(`expected integer, got ${value}`);
    }
    return BigInt(value);
  }
  return BigInt(value);
}

function u64BE(value: string | number | bigint): Uint8Array {
  const n = toBigInt(value);
  if (n < ZERO || n > U64_MAX) throw new Error(`u64 out of range: ${n}`);
  const out = new Uint8Array(8);
  let v = n;
  for (let i = 7; i >= 0; i--) {
    out[i] = Number(v & BYTE_MASK);
    v >>= EIGHT;
  }
  return out;
}

function i128BE(value: string | number | bigint): Uint8Array {
  let n = toBigInt(value) % I128_MOD;
  if (n < ZERO) n += I128_MOD;
  const out = new Uint8Array(16);
  for (let i = 15; i >= 0; i--) {
    out[i] = Number(n & BYTE_MASK);
    n >>= EIGHT;
  }
  return out;
}

function optionU64BE(value: string | number | bigint | null | undefined): Uint8Array {
  if (value === null || value === undefined) return Uint8Array.of(0);
  return concatBytes(Uint8Array.of(1), u64BE(value));
}

export function addressXdr(address: string): Uint8Array {
  const scVal = Address.fromString(address).toScVal();
  return new Uint8Array(scVal.toXDR());
}

export function networkIdFromPassphrase(networkPassphrase: string): Uint8Array {
  return sha256(utf8ToBytes(networkPassphrase));
}

const ACTION_TAGS: Record<DigestParams['action'], string> = {
  SPEND_FAST: 'SPEND_FAST',
  QUEUE_TX: 'QUEUE_TX',
  PULL_CORD: 'PULL_CORD',
  ROTATE_KEY: 'ROTATE_KEY',
  SET_ALLOW: 'SET_ALLOW',
};

export function buildDigest(params: DigestParams): Uint8Array {
  const tag = ACTION_TAGS[params.action];
  if (!tag) throw new Error(`unknown action: ${params.action}`);
  const tagBytes = utf8ToBytes(tag);
  if (tagBytes.length !== tag.length) throw new Error('unexpected action tag encoding');
  if (tagBytes.length > 255) throw new Error('action tag too long');

  const chunks: Uint8Array[] = [
    utf8ToBytes(PREFIX),
    networkIdFromPassphrase(params.networkPassphrase),
    addressXdr(params.contractId),
    Uint8Array.of(tagBytes.length),
    tagBytes,
    u64BE(params.nonce),
  ];

  switch (params.action) {
    case 'SPEND_FAST':
    case 'QUEUE_TX':
      chunks.push(
        addressXdr(params.token),
        addressXdr(params.to),
        i128BE(params.amount),
      );
      break;
    case 'PULL_CORD':
      chunks.push(
        optionU64BE(params.cancelId),
        addressXdr(params.token),
        addressXdr(params.safeRecipient),
      );
      break;
    case 'ROTATE_KEY': {
      const key =
        typeof params.newHotKey === 'string'
          ? hexToBytes(params.newHotKey)
          : params.newHotKey;
      if (key.length !== 32) throw new Error('newHotKey must be 32 bytes');
      chunks.push(key, Uint8Array.of(params.unfreeze ? 1 : 0));
      break;
    }
    case 'SET_ALLOW':
      chunks.push(
        addressXdr(params.target),
        Uint8Array.of(params.allowed ? 1 : 0),
      );
      break;
  }

  return sha256(concatBytes(...chunks));
}

export function buildDigestHex(params: DigestParams): string {
  return bytesToHex(buildDigest(params));
}

export function generateHotKeypair(): HotKeypair {
  const seed = new Uint8Array(32);
  globalThis.crypto.getRandomValues(seed);
  const keypair = Keypair.fromRawEd25519Seed(seed);
  return {
    algorithm: 'ed25519',
    publicKey: keypair.publicKey(),
    secretKey: keypair.secret(),
    seedHex: bytesToHex(seed),
    rawPublicKeyHex: bytesToHex(new Uint8Array(keypair.rawPublicKey())),
  };
}

export function hotKeypairFromSeed(seed: Uint8Array | string): HotKeypair {
  const seedBytes = typeof seed === 'string' ? hexToBytes(seed) : seed;
  if (seedBytes.length !== 32) throw new Error('Ed25519 seed must be 32 bytes');
  const keypair = Keypair.fromRawEd25519Seed(seedBytes);
  return {
    algorithm: 'ed25519',
    publicKey: keypair.publicKey(),
    secretKey: keypair.secret(),
    seedHex: bytesToHex(seedBytes),
    rawPublicKeyHex: bytesToHex(new Uint8Array(keypair.rawPublicKey())),
  };
}

export function generateRescueKeypair(): RescueKeypair {
  const seed = new Uint8Array(32);
  globalThis.crypto.getRandomValues(seed);
  const keys = ml_dsa65.keygen(seed);
  return {
    algorithm: 'ml-dsa-65',
    publicKey: bytesToHex(keys.publicKey),
    secretKey: bytesToHex(keys.secretKey),
    seed: bytesToHex(seed),
    fingerprint: bytesToHex(sha256(keys.publicKey)),
  };
}

export function rescueKeypairFromSeed(seed: Uint8Array | string): RescueKeypair {
  const seedBytes = typeof seed === 'string' ? hexToBytes(seed) : seed;
  if (seedBytes.length !== 32) throw new Error('ML-DSA-65 seed must be 32 bytes');
  const keys = ml_dsa65.keygen(seedBytes);
  return {
    algorithm: 'ml-dsa-65',
    publicKey: bytesToHex(keys.publicKey),
    secretKey: bytesToHex(keys.secretKey),
    seed: bytesToHex(seedBytes),
    fingerprint: bytesToHex(sha256(keys.publicKey)),
  };
}

export function computeRescueFingerprint(pubkey: string | Uint8Array): string {
  const bytes = typeof pubkey === 'string' ? hexToBytes(pubkey) : pubkey;
  if (bytes.length !== 1952) {
    throw new Error(`ML-DSA-65 public key must be 1952 bytes, got ${bytes.length}`);
  }
  return bytesToHex(sha256(bytes));
}

function resolveHotKeypair(secret: string | HotKeypair): Keypair {
  if (typeof secret !== 'string') {
    return Keypair.fromSecret(secret.secretKey);
  }
  if (secret.startsWith('S')) return Keypair.fromSecret(secret);
  return Keypair.fromRawEd25519Seed(hexToBytes(secret));
}

export function signHotAction(
  params: DigestParams,
  hotSecret: string | HotKeypair,
): Uint8Array {
  const digest = buildDigest(params);
  return new Uint8Array(resolveHotKeypair(hotSecret).sign(digest));
}

export function verifyHotSignature(
  params: DigestParams,
  signature: Uint8Array | string,
  hotPublicKey: string,
): boolean {
  const sig = typeof signature === 'string' ? hexToBytes(signature) : signature;
  if (sig.length !== 64) return false;
  const digest = buildDigest(params);
  return Keypair.fromPublicKey(hotPublicKey).verify(digest, sig);
}

export function signRescueAction(
  params: DigestParams,
  rescueSecret: string | RescueKeypair,
  context: string = MLDSA_CONTEXT,
): Uint8Array {
  const secretHex =
    typeof rescueSecret === 'string' ? rescueSecret : rescueSecret.secretKey;
  const secretKey = hexToBytes(secretHex);
  if (secretKey.length !== 4032) {
    throw new Error(`ML-DSA-65 secret key must be 4032 bytes, got ${secretKey.length}`);
  }
  return ml_dsa65.sign(buildDigest(params), secretKey, {
    context: utf8ToBytes(context),
  });
}

export function verifyRescueSignature(
  params: DigestParams,
  signature: Uint8Array | string,
  rescuePublicKey: string | Uint8Array,
  context: string = MLDSA_CONTEXT,
): boolean {
  const sig = typeof signature === 'string' ? hexToBytes(signature) : signature;
  if (sig.length !== 3309) return false;
  const pub =
    typeof rescuePublicKey === 'string'
      ? hexToBytes(rescuePublicKey)
      : rescuePublicKey;
  if (pub.length !== 1952) return false;
  return ml_dsa65.verify(sig, buildDigest(params), pub, {
    context: utf8ToBytes(context),
  });
}

export function parseTokenAmount(value: string | number | bigint, decimals = 7): bigint {
  if (typeof value === 'bigint') return value * TEN ** BigInt(decimals);
  const text = String(value).trim();
  if (!/^-?\d+(\.\d+)?$/.test(text)) throw new Error(`invalid amount: ${value}`);
  const negative = text.startsWith('-');
  const unsigned = negative ? text.slice(1) : text;
  const [whole, frac = ''] = unsigned.split('.');
  if (frac.length > decimals) {
    throw new Error(`amount has too many decimals (max ${decimals}): ${value}`);
  }
  const base = TEN ** BigInt(decimals);
  const raw = BigInt(whole) * base + BigInt(frac.padEnd(decimals, '0') || '0');
  return negative ? -raw : raw;
}

export function formatTokenAmount(raw: string | number | bigint, decimals = 7): string {
  const n = toBigInt(raw);
  const negative = n < ZERO;
  const abs = negative ? -n : n;
  const base = TEN ** BigInt(decimals);
  const whole = abs / base;
  const frac = (abs % base).toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole.toString()}${frac ? `.${frac}` : ''}`;
}
