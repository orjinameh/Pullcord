import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildDigestHex, bytesToHex, networkIdFromPassphrase } from '../src/crypto.js';
import type { DigestParams } from '../src/types.js';

interface Vector {
  name: string;
  action: DigestParams['action'];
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
  digest: string;
}

interface VectorFile {
  version: number;
  networkPassphrase: string;
  networkId: string;
  context: string;
  contractId: string;
  vectors: Vector[];
}

const vectorsPath = resolve(__dirname, '../../../test-vectors/pullcord-vectors.json');
const doc = JSON.parse(readFileSync(vectorsPath, 'utf8')) as VectorFile;

describe('cross-language golden digest vectors', () => {
  it('matches the committed network id and context', () => {
    expect(bytesToHex(networkIdFromPassphrase(doc.networkPassphrase))).toBe(doc.networkId);
    expect(doc.context).toBe('pullcord:v1');
    expect(doc.version).toBe(1);
  });

  for (const v of doc.vectors) {
    it(`matches digest for ${v.name}`, () => {
      const base = {
        networkPassphrase: doc.networkPassphrase,
        contractId: doc.contractId,
        nonce: v.nonce,
      };
      let params: DigestParams;
      if (v.action === 'SPEND_FAST' || v.action === 'QUEUE_TX') {
        params = {
          ...base,
          action: v.action,
          token: v.token!,
          to: v.to!,
          amount: v.amount!,
        };
      } else if (v.action === 'PULL_CORD') {
        params = {
          ...base,
          action: 'PULL_CORD',
          cancelId: v.cancelId ?? null,
          token: v.token!,
          safeRecipient: v.safeRecipient!,
        };
      } else if (v.action === 'ROTATE_KEY') {
        params = {
          ...base,
          action: 'ROTATE_KEY',
          newHotKey: v.newHotKey!,
          unfreeze: v.unfreeze!,
        };
      } else {
        params = {
          ...base,
          action: 'SET_ALLOW',
          target: v.target!,
          allowed: v.allowed!,
        };
      }
      expect(buildDigestHex(params)).toBe(v.digest);
    });
  }
});
