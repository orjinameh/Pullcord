import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VAULT_EVENTS, formatAlert, formatUnits, parseChainRow } from '../lib/alerts.ts';

const vaultId = `C${'A'.repeat(55)}`;
const token = `C${'B'.repeat(55)}`;
const txHash = 'a'.repeat(64);
const ctx = {
  vaultId,
  txHash,
  testUsdcContractId: token,
  appUrl: 'https://example.test',
  explorerTxUrl: `https://explorer.test/tx/${txHash}`,
};

test('a valid indexer row is read; anything else is ignored', () => {
  const row = { contract_id: vaultId, transaction_hash: txHash, ledger_sequence: 100 };
  assert.deepEqual(parseChainRow(row), { contractId: vaultId, txHash, ledger: 100 });
  assert.equal(parseChainRow({ ...row, contract_id: 'nope' }), null);
  assert.equal(parseChainRow({ ...row, transaction_hash: 'nope' }), null);
  assert.equal(parseChainRow({ ...row, ledger_sequence: -1 }), null);
  assert.equal(parseChainRow(null), null);
});

test('amounts use 7 decimals without rounding', () => {
  assert.equal(formatUnits(600000000n), '60');
  assert.equal(formatUnits(15000000n), '1.5');
  assert.equal(formatUnits(1n), '0.0000001');
});

test('a queued transfer alert says how much, when, and what to do', () => {
  const text = formatAlert(
    { name: 'outflow_queued', topics: [1n], data: { to: `G${'C'.repeat(55)}`, token, amount: 600000000n, execute_after: 1798000000n } },
    ctx,
  );
  assert.match(text, /60 tUSDC/);
  assert.match(text, /transfer #1/);
  assert.match(text, /UTC/);
  assert.match(text, /pull the cord/);
  assert.ok(text.includes(ctx.explorerTxUrl));
});

test('an unknown token is not labelled tUSDC', () => {
  const text = formatAlert({ name: 'fast_spend', topics: ['GABC'], data: { token: 'COTHER', amount: 10000000n } }, ctx);
  assert.doesNotMatch(text, /tUSDC/);
});

test('cord pull without a cancelled transfer does not mention one', () => {
  const text = formatAlert(
    { name: 'cord_pulled', topics: ['GSAFE'], data: { token, swept_amount: 10000000n, cancelled_id: null } },
    ctx,
  );
  assert.match(text, /frozen/);
  assert.doesNotMatch(text, /cancelled/);
});

test('unrelated events produce no alert', () => {
  assert.equal(formatAlert({ name: 'transfer', topics: [], data: {} }, ctx), null);
});

test('every contract event has a message and is watched by the pipeline', () => {
  const contract = readFileSync(new URL('../contracts/pullcord_vault/src/lib.rs', import.meta.url), 'utf8');
  const inContract = [...contract.matchAll(/#\[contractevent\][\s\S]*?pub struct (\w+)/g)].map((m) =>
    m[1].replace(/(?<!^)([A-Z])/g, '_$1').toLowerCase(),
  );
  assert.deepEqual([...inContract].sort(), [...VAULT_EVENTS].sort());

  const pipeline = readFileSync(new URL('../goldsky/pullcord-alerts.yaml', import.meta.url), 'utf8');
  for (const name of VAULT_EVENTS) {
    assert.ok(pipeline.includes(`'%${name}%'`), `pipeline is missing ${name}`);
    assert.ok(formatAlert({ name, topics: ['1'], data: { token, amount: 1n, swept_amount: 1n } }, ctx));
  }
});
