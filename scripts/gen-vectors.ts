/**
 * Generates the canonical PullCord digest test vectors shared byte-for-byte
 * between the Rust contract tests and the TypeScript SDK tests.
 *
 * Run with: npm run gen:vectors
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDigestHex, networkIdFromPassphrase, bytesToHex } from '../packages/client/src/crypto.js';

const NETWORK_PASSPHRASE = 'Test SDF Network ; September 2015';
const CONTRACT_ID = 'CB3XO53XO53XO53XO53XO53XO53XO53XO53XO53XO53XO53XO53XOJMC';
const TOKEN = 'CAIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRDB3V';
const TO = 'GARCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCFRVX';
const THIEF = 'GAZTGMZTGMZTGMZTGMZTGMZTGMZTGMZTGMZTGMZTGMZTGMZTGMZTHCM6';
const SAFE_HAVEN = 'CBCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEJ5HZ';

type RawVector = {
  name: string;
  action: 'SPEND_FAST' | 'QUEUE_TX' | 'PULL_CORD' | 'ROTATE_KEY' | 'SET_ALLOW';
  nonce: string;
  token?: string;
  to?: string;
  amount?: string;
  safeRecipient?: string;
  cancelId?: string | null;
  newHotKey?: string;
  unfreeze?: boolean;
  target?: string;
  allowed?: boolean;
};

const rawVectors: RawVector[] = [
  {
    name: 'spend_fast_15_usdc',
    action: 'SPEND_FAST',
    nonce: '7',
    token: TOKEN,
    to: TO,
    amount: '150000000',
  },
  {
    name: 'queue_transfer_4500_usdc',
    action: 'QUEUE_TX',
    nonce: '8',
    token: TOKEN,
    to: THIEF,
    amount: '45000000000',
  },
  {
    name: 'pull_cord_cancel_1',
    action: 'PULL_CORD',
    nonce: '0',
    token: TOKEN,
    safeRecipient: SAFE_HAVEN,
    cancelId: '1',
  },
  {
    name: 'pull_cord_no_cancel',
    action: 'PULL_CORD',
    nonce: '3',
    token: TOKEN,
    safeRecipient: SAFE_HAVEN,
    cancelId: null,
  },
  {
    name: 'rotate_hot_key_unfreeze',
    action: 'ROTATE_KEY',
    nonce: '1',
    newHotKey: '55'.repeat(32),
    unfreeze: true,
  },
  {
    name: 'set_allowlist_true',
    action: 'SET_ALLOW',
    nonce: '2',
    target: THIEF,
    allowed: true,
  },
];

const vectors = rawVectors.map((v) => {
  const base = {
    networkPassphrase: NETWORK_PASSPHRASE,
    contractId: CONTRACT_ID,
    nonce: v.nonce,
  };
  let digest: string;
  if (v.action === 'SPEND_FAST' || v.action === 'QUEUE_TX') {
    digest = buildDigestHex({
      ...base,
      action: v.action,
      token: v.token!,
      to: v.to!,
      amount: v.amount!,
    });
  } else if (v.action === 'PULL_CORD') {
    digest = buildDigestHex({
      ...base,
      action: 'PULL_CORD',
      cancelId: v.cancelId ?? null,
      token: v.token!,
      safeRecipient: v.safeRecipient!,
    });
  } else if (v.action === 'ROTATE_KEY') {
    digest = buildDigestHex({
      ...base,
      action: 'ROTATE_KEY',
      newHotKey: v.newHotKey!,
      unfreeze: v.unfreeze!,
    });
  } else {
    digest = buildDigestHex({
      ...base,
      action: 'SET_ALLOW',
      target: v.target!,
      allowed: v.allowed!,
    });
  }
  return { ...v, digest };
});

const doc = {
  version: 1,
  networkPassphrase: NETWORK_PASSPHRASE,
  networkId: bytesToHex(networkIdFromPassphrase(NETWORK_PASSPHRASE)),
  context: 'pullcord:v1',
  contractId: CONTRACT_ID,
  vectors,
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outPath = resolve(root, 'test-vectors/pullcord-vectors.json');
writeFileSync(outPath, `${JSON.stringify(doc, null, 2)}\n`);
console.log(`Wrote ${vectors.length} vectors to ${outPath}`);
