import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RECOVER_MAX_AGE_MS, isFreshProof, recoveryMessage } from '../lib/recover.ts';

test('a recovery proof is bound to the vault, the wallet and the time', () => {
  const read = (...args) => new TextDecoder().decode(recoveryMessage(...args));
  const base = read('CVAULT', 'GOWNER', 1000);
  assert.notEqual(base, read('COTHER', 'GOWNER', 1000));
  assert.notEqual(base, read('CVAULT', 'GOTHER', 1000));
  assert.notEqual(base, read('CVAULT', 'GOWNER', 1001));
});

test('old, future or malformed proofs are refused', () => {
  const now = 1_800_000_000_000;
  assert.ok(isFreshProof(now, now));
  assert.ok(!isFreshProof(now - RECOVER_MAX_AGE_MS - 1, now));
  assert.ok(!isFreshProof(now + RECOVER_MAX_AGE_MS + 1, now));
  assert.ok(!isFreshProof(Number.NaN, now));
});
