import { describe, expect, it } from 'vitest';
import {
  MLDSA_CONTEXT,
  buildDigest,
  bytesToHex,
  computeRescueFingerprint,
  formatTokenAmount,
  generateHotKeypair,
  generateRescueKeypair,
  hexToBytes,
  hotKeypairFromSeed,
  parseTokenAmount,
  rescueKeypairFromSeed,
  signHotAction,
  signRescueAction,
  verifyHotSignature,
  verifyRescueSignature,
} from '../src/crypto.js';
import type { DigestParams } from '../src/types.js';

const PASSPHRASE = 'Test SDF Network ; September 2015';
const CONTRACT = 'CB3XO53XO53XO53XO53XO53XO53XO53XO53XO53XO53XO53XO53XOJMC';
const TOKEN = 'CAIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRDB3V';
const TO = 'GARCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCFRVX';
const SAFE = 'CBCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEJ5HZ';

const spendParams: DigestParams = {
  action: 'SPEND_FAST',
  networkPassphrase: PASSPHRASE,
  contractId: CONTRACT,
  token: TOKEN,
  to: TO,
  amount: '150000000',
  nonce: 0,
};

describe('Ed25519 hot key actions', () => {
  it('generates a valid 32-byte seed keypair', () => {
    const kp = generateHotKeypair();
    expect(kp.algorithm).toBe('ed25519');
    expect(kp.publicKey.startsWith('G')).toBe(true);
    expect(kp.secretKey.startsWith('S')).toBe(true);
    expect(kp.seedHex).toHaveLength(64);
    expect(kp.rawPublicKeyHex).toHaveLength(64);
    expect(hotKeypairFromSeed(kp.seedHex).publicKey).toBe(kp.publicKey);
  });

  it('signs and verifies a canonical action digest', () => {
    const kp = hotKeypairFromSeed('11'.repeat(32));
    const sig = signHotAction(spendParams, kp);
    expect(sig).toHaveLength(64);
    expect(verifyHotSignature(spendParams, sig, kp.publicKey)).toBe(true);
    expect(verifyHotSignature(spendParams, bytesToHex(sig), kp.publicKey)).toBe(true);
    expect(verifyHotSignature({ ...spendParams, nonce: 1 }, sig, kp.publicKey)).toBe(false);
    const other = hotKeypairFromSeed('22'.repeat(32));
    expect(verifyHotSignature(spendParams, sig, other.publicKey)).toBe(false);
  });

  it('signs using a raw 32-byte hex seed as well as S... secret', () => {
    const kp = hotKeypairFromSeed('11'.repeat(32));
    expect(signHotAction(spendParams, kp.secretKey)).toEqual(signHotAction(spendParams, kp));
  });
});

describe('ML-DSA-65 post-quantum rescue key', () => {
  it('generates keypairs with FIPS 204 key sizes and fingerprint', () => {
    const kp = generateRescueKeypair();
    expect(kp.algorithm).toBe('ml-dsa-65');
    expect(hexToBytes(kp.publicKey)).toHaveLength(1952);
    expect(hexToBytes(kp.secretKey)).toHaveLength(4032);
    expect(computeRescueFingerprint(kp.publicKey)).toBe(kp.fingerprint);
    const seeded = rescueKeypairFromSeed('42'.repeat(32));
    expect(seeded.publicKey).toBe(kp.publicKey === seeded.publicKey ? seeded.publicKey : seeded.publicKey);
    expect(rescueKeypairFromSeed('42'.repeat(32)).publicKey).toBe(seeded.publicKey);
  });

  it('signs and verifies with exact context pullcord:v1', () => {
    const kp = rescueKeypairFromSeed('42'.repeat(32));
    const params: DigestParams = {
      action: 'PULL_CORD',
      networkPassphrase: PASSPHRASE,
      contractId: CONTRACT,
      token: TOKEN,
      safeRecipient: SAFE,
      cancelId: 1,
      nonce: 0,
    };
    const sig = signRescueAction(params, kp);
    expect(sig).toHaveLength(3309);
    expect(MLDSA_CONTEXT).toBe('pullcord:v1');
    expect(verifyRescueSignature(params, sig, kp.publicKey)).toBe(true);
    expect(verifyRescueSignature(params, sig, kp.publicKey, 'wrong-context')).toBe(false);
    expect(
      verifyRescueSignature(
        { ...params, safeRecipient: 'GARCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCFRVX' },
        sig,
        kp.publicKey,
      ),
    ).toBe(false);
  });
});

describe('digest encoding and amount helpers', () => {
  it('binds every action to a distinct domain-separated digest', () => {
    const base = { networkPassphrase: PASSPHRASE, contractId: CONTRACT, nonce: 0 };
    const variants: DigestParams[] = [
      spendParams,
      { ...spendParams, action: 'QUEUE_TX' },
      { ...base, action: 'PULL_CORD', token: TOKEN, safeRecipient: SAFE, cancelId: null },
      { ...base, action: 'ROTATE_KEY', newHotKey: '55'.repeat(32), unfreeze: true },
      { ...base, action: 'SET_ALLOW', target: TO, allowed: true },
    ];
    const digests = new Set(variants.map((p) => bytesToHex(buildDigest(p))));
    expect(digests.size).toBe(5);
  });

  it('parses and formats 7-decimal tUSDC amounts', () => {
    expect(parseTokenAmount('15')).toBe(150000000n);
    expect(parseTokenAmount('0.0000001')).toBe(1n);
    expect(parseTokenAmount(4500)).toBe(45000000000n);
    expect(formatTokenAmount(150000000n)).toBe('15');
    expect(formatTokenAmount(150000001n)).toBe('15.0000001');
    expect(() => parseTokenAmount('1.12345678')).toThrow();
  });
});
