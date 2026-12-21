#!/usr/bin/env node
/**
 * Verifies, against Stellar Testnet, every transaction hash that PullCord cites:
 *   - the explorer links in README.md
 *   - deployments/testnet.json (deploy transactions and the recorded E2E run)
 *
 * For each hash it asks Horizon first (full history), then Soroban RPC
 * (recent history only), and checks that the transaction SUCCEEDED. Where
 * deployments/testnet.json recorded a ledger number, it must match too.
 *
 * No dependencies. Node 20+.   Usage:  node scripts/verify-testnet.mjs
 * Optional env: HORIZON_URL, SOROBAN_RPC_URL
 * Exit code: 0 = every cited transaction verified, 1 = something did not.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HORIZON = (process.env.HORIZON_URL || 'https://horizon-testnet.stellar.org').replace(/\/$/, '');
const RPC = (process.env.SOROBAN_RPC_URL || 'https://soroban-testnet.stellar.org').replace(/\/$/, '');
const HASH = /^[0-9a-f]{64}$/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** hash -> { labels: Set<string>, ledger?: number } */
const txs = new Map();
function add(hash, label, ledger) {
  if (typeof hash !== 'string' || !HASH.test(hash)) return;
  const entry = txs.get(hash) ?? { labels: new Set() };
  entry.labels.add(label);
  if (Number.isInteger(ledger)) entry.ledger = ledger;
  txs.set(hash, entry);
}

const deployments = JSON.parse(readFileSync(path.join(root, 'deployments/testnet.json'), 'utf8'));
for (const [name, hash] of Object.entries(deployments.deployTxs ?? {})) {
  add(hash, `deployments: ${name}`);
}
for (const [name, step] of Object.entries(deployments.e2e?.steps ?? {})) {
  add(step?.txHash, `deployments: e2e.${name}`, step?.ledger);
}
const readme = readFileSync(path.join(root, 'README.md'), 'utf8');
for (const m of readme.matchAll(/explorer\/testnet\/tx\/([0-9a-f]{64})/g)) {
  add(m[1], 'README.md');
}

async function request(url, init) {
  let last = 'no response';
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
      if (res.status === 429 || res.status >= 500) {
        last = `HTTP ${res.status}`;
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      const body = await res.json().catch(() => null);
      return { status: res.status, body };
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
      await sleep(1000 * 2 ** attempt);
    }
  }
  return { status: 0, error: last };
}

/** Returns { state: 'ok'|'failed'|'missing'|'error', via, ledger, note } */
async function lookup(hash) {
  const h = await request(`${HORIZON}/transactions/${hash}`);
  if (h.status === 200 && h.body) {
    return h.body.successful === true
      ? { state: 'ok', via: 'Horizon', ledger: h.body.ledger }
      : { state: 'failed', via: 'Horizon', ledger: h.body.ledger, note: 'transaction is on-chain but did not succeed' };
  }
  const r = await request(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: { hash } }),
  });
  const status = r.body?.result?.status;
  if (status === 'SUCCESS') return { state: 'ok', via: 'Soroban RPC', ledger: r.body.result.ledger };
  if (status === 'FAILED') return { state: 'failed', via: 'Soroban RPC', ledger: r.body.result.ledger, note: 'transaction failed on-chain' };
  if (h.status === 404 || status === 'NOT_FOUND') {
    return { state: 'missing', note: 'not found on Horizon or Soroban RPC (Testnet history can be pruned or reset)' };
  }
  return { state: 'error', note: h.error || r.error || `unexpected response (Horizon ${h.status}, RPC ${r.status})` };
}

async function main() {
  const hashes = [...txs.keys()];
  console.log(`Checking ${hashes.length} Testnet transactions cited by PullCord\n  Horizon: ${HORIZON}\n  RPC:     ${RPC}\n`);
  const results = new Array(hashes.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (next < hashes.length) {
        const i = next++;
        const hash = hashes[i];
        const res = await lookup(hash);
        const expected = txs.get(hash).ledger;
        if (res.state === 'ok' && expected !== undefined && Number(res.ledger) !== expected) {
          res.state = 'mismatch';
          res.note = `ledger ${res.ledger} on-chain, ${expected} recorded in deployments/testnet.json`;
        }
        results[i] = res;
      }
    }),
  );

  let bad = 0;
  hashes.forEach((hash, i) => {
    const res = results[i];
    const labels = [...txs.get(hash).labels].join(', ');
    if (res.state === 'ok') {
      console.log(`  OK        ${hash.slice(0, 12)}…  ledger ${res.ledger}  via ${res.via}  (${labels})`);
    } else {
      bad++;
      console.log(`  ${res.state.toUpperCase().padEnd(9)} ${hash}  ${res.note ?? ''}  (${labels})`);
    }
  });

  console.log(`\n${hashes.length - bad}/${hashes.length} verified.`);
  if (bad > 0) {
    console.log('Some transactions could not be verified. Check the explorer links in README.md, or re-run later.');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
