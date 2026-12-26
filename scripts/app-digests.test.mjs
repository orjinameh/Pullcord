// Run with: node --test scripts/app-digests.test.mjs
// The web app signs with lib/pullcord, so check it against the same golden
// digests as the SDK and the contract.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildDigestHex, bytesToHex, networkIdFromPassphrase } from '../lib/pullcord/crypto.ts';

const doc = JSON.parse(readFileSync(new URL('../test-vectors/pullcord-vectors.json', import.meta.url), 'utf8'));

test('app network id matches the golden vectors', () => {
  assert.equal(bytesToHex(networkIdFromPassphrase(doc.networkPassphrase)), doc.networkId);
});

test('the vector file covers every action', () => {
  const actions = new Set(doc.vectors.map((v) => v.action));
  assert.deepEqual([...actions].sort(), ['PULL_CORD', 'QUEUE_TX', 'ROTATE_KEY', 'SET_ALLOW', 'SPEND_FAST']);
});

for (const { name, digest, ...fields } of doc.vectors) {
  test(`app digest matches ${name}`, () => {
    const params = { networkPassphrase: doc.networkPassphrase, contractId: doc.contractId, ...fields };
    if (fields.action === 'PULL_CORD') params.cancelId = fields.cancelId ?? null;
    assert.equal(buildDigestHex(params), digest);
  });
}
