// Run with: node --test scripts/relay-policy.test.mjs   (Node 22.18+ strips TypeScript types natively)
import test from 'node:test';
import assert from 'node:assert/strict';
import { RESCUE_FUNCTIONS, RESCUE_LIMITS, isRescueCall } from '../lib/server/relay-policy.ts';

test('pull_cord and rotate_hot_key are rescue calls', () => {
  assert.equal(isRescueCall({ contractId: 'C', fn: 'pull_cord', args: [] }), true);
  assert.equal(isRescueCall({ contractId: 'C', fn: 'rotate_hot_key', args: [] }), true);
});

test('everyday and unknown calls are not rescue calls', () => {
  for (const fn of ['spend_fast', 'queue_transfer', 'settle_queued', 'set_allowlist', 'mint', 'transfer', 'Pull_Cord', 'pull_cord ']) {
    assert.equal(isRescueCall({ fn }), false, fn);
  }
});

test('malformed input is never a rescue call', () => {
  for (const v of [null, undefined, 0, 'pull_cord', [], {}, { fn: 5 }, { fn: null }, { signedClassicXdr: 'AAAA' }]) {
    assert.equal(isRescueCall(v), false);
  }
});

test('only the two rescue functions are exempt', () => {
  assert.deepEqual([...RESCUE_FUNCTIONS].sort(), ['pull_cord', 'rotate_hot_key']);
});

test('rescue limits are finite and positive', () => {
  for (const n of Object.values(RESCUE_LIMITS)) assert.ok(Number.isInteger(n) && n > 0);
});
