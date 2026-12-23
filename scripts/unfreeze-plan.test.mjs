// Run with: node --test scripts/unfreeze-plan.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { planUnfreeze } from '../lib/unfreeze-plan.ts';

const p = (id, cancelled = false, settled = false) => ({ id, cancelled, settled });

test('nothing queued: safe to unfreeze straight away', () => {
  assert.deepEqual(planUnfreeze(1, []), { ok: true, cancelIds: [] });
});

test('every open transfer must be cancelled first', () => {
  const plan = planUnfreeze(5, [p(1, true), p(2), p(3, false, true), p(4)]);
  assert.deepEqual(plan, { ok: true, cancelIds: [2, 4] });
});

test('a missing entry blocks unfreezing', () => {
  assert.equal(planUnfreeze(4, [p(1, true), p(3, true)]).ok, false);
});

test('more queued than were listed blocks unfreezing', () => {
  const listed = Array.from({ length: 200 }, (_, i) => p(i + 1, true));
  assert.equal(planUnfreeze(202, listed).ok, false);
});

test('unreadable counter blocks unfreezing', () => {
  for (const n of [0, -1, NaN, 1.5]) assert.equal(planUnfreeze(n, []).ok, false, String(n));
});
