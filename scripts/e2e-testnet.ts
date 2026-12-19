/**
 * Runs the complete live Testnet 3-click flow against the real HTTP API and
 * writes verified public IDs / tx hashes into deployments/testnet.json.
 *
 * Run: npm run e2e:testnet (after npm run deploy:testnet)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import {
  EXPLORER_BASE_URL,
  NETWORK_PASSPHRASE,
  REPO_ROOT,
  RPC_URL,
  explorerContractUrl,
  explorerTxUrl,
} from '../apps/api/src/config.js';
import { buildApp } from '../apps/api/src/app.js';
import {
  PullCordClient,
  formatTokenAmount,
  type DemoSession,
  type TxProof,
} from '@pullcord/client';

const DEPLOYMENTS_PATH = `${REPO_ROOT}/deployments/testnet.json`;
const USDC_DECIMALS = 7;

function shortProof(proof: TxProof) {
  return {
    ok: proof.ok,
    txHash: proof.txHash ?? null,
    ledger: proof.ledger ?? null,
    status: proof.status ?? null,
    explorerUrl: proof.explorerUrl ?? null,
    errorCode: proof.errorCode ?? null,
    errorMessage: proof.errorMessage ?? null,
  };
}

function appendTxToDeployment(data: Record<string, unknown>, key: string, txHash: string | undefined) {
  const map = (data.e2eTxHashes as Record<string, string | null>) ?? {};
  if (txHash) map[key] = txHash;
  data.e2eTxHashes = map;
}

async function main() {
  if (!existsSync(DEPLOYMENTS_PATH)) {
    throw new Error('deployments/testnet.json is missing. Run npm run deploy:testnet first.');
  }
  const existing = JSON.parse(readFileSync(DEPLOYMENTS_PATH, 'utf8')) as Record<string, unknown>;
  if (!existing.testUsdcContractId || !existing.pullCordVaultWasmHash) {
    throw new Error('deployments/testnet.json is missing testUsdcContractId/pullCordVaultWasmHash. Run npm run deploy:testnet first.');
  }

  const app = buildApp();
  const apiBaseUrl = await app.listen({ port: 0, host: '127.0.0.1' });
  console.log(`[e2e] temporary API listening at ${apiBaseUrl}`);
  const client = new PullCordClient({
    apiBaseUrl,
    rpcUrl: RPC_URL,
    networkPassphrase: NETWORK_PASSPHRASE,
    explorerBaseUrl: EXPLORER_BASE_URL,
  });

  let session: DemoSession | undefined;
  const e2eLog: Record<string, unknown> = {
    ranAt: new Date().toISOString(),
    apiBaseUrl,
    ok: false,
  };

  try {
    // Provision a fresh throwaway demo session (includes the $15 fast-lane spend).
    console.log('[e2e] provisioning fresh demo session...');
    session = await client.provisionDemoSession();
    console.log(`[e2e] demo session ${session.id}`);
    console.log(`[e2e] old account: ${session.oldAccount.publicKey}`);
    console.log(`[e2e] thief: ${session.thiefAddress}`);
    console.log(`[e2e] vault: ${session.contractIds.pullCordVault}`);
    console.log(`[e2e] safe haven: ${session.contractIds.safeHavenVault}`);
    console.log(`[e2e] token: ${session.contractIds.testUsdc}`);
    console.log(`[e2e] initial fast spend: ${session.initialFastSpend?.txHash} ($${formatTokenAmount(session.initialFastSpend?.amountRaw ?? 0n, USDC_DECIMALS)})`);

    if (!session.initialFastSpend?.txHash) {
      throw new Error('Provisioning did not produce an initial fast-lane spend tx hash');
    }

    // Step 1: demonstrate the old broken way — drain the classic old account.
    console.log('[e2e] step 1: simulating old-account drain ($4,500)...');
    const oldDrain = await client.simulateOldAccountDrain(session, '4500');
    console.log(`[e2e] old-account drain: ${JSON.stringify(shortProof(oldDrain))}`);
    if (!oldDrain.ok || !oldDrain.txHash) {
      throw new Error(`Old-account drain failed: ${oldDrain.errorCode ?? oldDrain.errorMessage ?? 'unknown'}`);
    }

    // Step 2a: direct tUSDC.transfer(vault, thief, $4,500) must be rejected by
    // PullCordVault.__check_auth with DirectAuthForbidden (#11).
    console.log('[e2e] step 2a: attempting direct token bypass from vault...');
    const bypass = await client.attemptDirectBypass(session, '4500');
    console.log(`[e2e] direct bypass: ${JSON.stringify(shortProof(bypass))}`);
    if (bypass.ok || bypass.errorCode !== 'DirectAuthForbidden') {
      throw new Error(`Direct bypass was not rejected with DirectAuthForbidden: ${JSON.stringify(shortProof(bypass))}`);
    }

    // Step 2b: force the large transfer into the cancellable holding lane.
    console.log('[e2e] step 2b: queueing $4,500 transfer in holding lane...');
    const queued = await client.queueLargeTransfer(session, '4500');
    console.log(`[e2e] queued pendingId=${queued.pendingId} tx=${queued.txHash}`);
    if (!queued.txHash) {
      throw new Error('queueLargeTransfer did not return a tx hash');
    }

    // Step 3: pull the emergency cord with client-side ML-DSA-65 signature.
    console.log('[e2e] step 3: pulling emergency cord with ML-DSA-65 rescue signature...');
    const pulled = await client.pullEmergencyCord(session, queued.pendingId);
    console.log(`[e2e] pull_cord: ${JSON.stringify(shortProof(pulled))} swept=${pulled.sweptAmount}`);
    if (!pulled.ok || !pulled.txHash) {
      throw new Error(`pull_cord failed: ${pulled.errorCode ?? pulled.errorMessage ?? 'unknown'}`);
    }

    // Step 4: stolen hot key retry after freeze must fail with HotKeyRevoked (#2).
    console.log('[e2e] step 4: retrying stolen hot key spend ($5)...');
    const retry = await client.retryStolenKeySpend(session, '5');
    console.log(`[e2e] stolen-key retry: ${JSON.stringify(shortProof(retry))}`);
    if (retry.ok || retry.errorCode !== 'HotKeyRevoked') {
      throw new Error(`Stolen-key spend was not rejected with HotKeyRevoked: ${JSON.stringify(shortProof(retry))}`);
    }

    // Verify final live on-chain state.
    const finalState = await client.getLiveState(session.contractIds.pullCordVault, [
      session.contractIds.pullCordVault,
      session.contractIds.safeHavenVault,
      session.thiefAddress,
      session.oldAccount.publicKey,
    ]);
    const vaultBalance = finalState.balances[session.contractIds.pullCordVault];
    const safeHavenBalance = finalState.balances[session.contractIds.safeHavenVault];
    const pending = finalState.pending.find((p) => p.id === queued.pendingId);
    console.log(
      `[e2e] final state: frozen=${finalState.status.frozen} vaultBalance=${vaultBalance} safeHavenBalance=${safeHavenBalance} pendingCancelled=${pending?.cancelled}`,
    );
    if (!finalState.status.frozen) throw new Error('Vault is not frozen after pull_cord');
    if (vaultBalance !== '0') throw new Error(`Vault balance is not zero after pull_cord: ${vaultBalance}`);
    if (!pending?.cancelled) throw new Error('Queued theft was not marked cancelled');
    if (safeHavenBalance === '0') throw new Error('Safe Haven did not receive swept tUSDC');

    const steps = {
      initialFastSpend: {
        amount: '15',
        amountRaw: session.initialFastSpend.amountRaw,
        ...shortProof({
          ok: true,
          txHash: session.initialFastSpend.txHash,
          ledger: session.initialFastSpend.ledger,
          explorerUrl: session.initialFastSpend.explorerUrl,
        }),
      },
      oldAccountDrain: {
        amount: '4500',
        ...shortProof(oldDrain),
      },
      directBypassRejected: {
        amount: '4500',
        ...shortProof(bypass),
      },
      queueTransfer: {
        amount: '4500',
        pendingId: queued.pendingId,
        executeAfter: queued.executeAfter,
        ...shortProof(queued.proof),
      },
      pullCord: {
        pendingId: queued.pendingId,
        sweptAmountRaw: pulled.sweptAmount ?? null,
        sweptAmount: formatTokenAmount(pulled.sweptAmount ?? 0n, USDC_DECIMALS),
        safeHaven: pulled.safeHaven,
        ...shortProof(pulled),
      },
      retryStolenKeySpendRejected: {
        amount: '5',
        expectedErrorCode: 'HotKeyRevoked',
        ...shortProof(retry),
      },
      finalState: {
        frozen: finalState.status.frozen,
        hotNonce: finalState.status.hotNonce,
        rescueNonce: finalState.status.rescueNonce,
        vaultBalanceRaw: vaultBalance,
        safeHavenBalanceRaw: safeHavenBalance,
        thiefBalanceRaw: finalState.balances[session.thiefAddress],
        oldAccountBalanceRaw: finalState.balances[session.oldAccount.publicKey],
        pendingCancelled: pending?.cancelled ?? false,
        pendingSettled: pending?.settled ?? false,
      },
    };

    const e2eTxHashes: Record<string, string | null> = {
      createAccounts: session.txHashes.createAccounts ?? null,
      deployPullCordVault: session.txHashes.deployPullCordVault ?? null,
      deploySafeHavenVault: session.txHashes.deploySafeHavenVault ?? null,
      initPullCordVault: session.txHashes.initPullCordVault ?? null,
      initSafeHavenVault: session.txHashes.initSafeHavenVault ?? null,
      mintOldAccount: session.txHashes.mintOldAccount ?? null,
      mintVault: session.txHashes.mintVault ?? null,
      initialFastSpend: session.initialFastSpend.txHash ?? null,
      oldAccountDrain: oldDrain.txHash ?? null,
      queueTransfer: queued.txHash ?? null,
      pullCord: pulled.txHash ?? null,
    };

    const updated = {
      ...existing,
      protocolVersion: existing.protocolVersion ?? '30',
      demoSessionId: session.id,
      pullCordVaultContractId: session.contractIds.pullCordVault,
      safeHavenContractId: session.contractIds.safeHavenVault,
      demoAccounts: {
        oldAccount: session.oldAccount.publicKey,
        thiefAddress: session.thiefAddress,
        coffeeMerchant: session.coffeeMerchant ?? null,
        hotPublicKey: session.hotKeypair.publicKey,
        rescuePublicKeyFingerprint: session.rescueKeypair.fingerprint,
      },
      demoVaultConfig: session.config,
      e2eTxHashes,
      e2eExplorerUrls: {
        ...Object.fromEntries(
          Object.entries(e2eTxHashes)
            .filter(([, hash]) => Boolean(hash))
            .map(([k, hash]) => [k, explorerTxUrl(hash as string)]),
        ),
        pullCordVaultContract: explorerContractUrl(session.contractIds.pullCordVault),
        safeHavenContract: explorerContractUrl(session.contractIds.safeHavenVault),
        testUsdcContract: explorerContractUrl(session.contractIds.testUsdc),
      },
      e2e: {
        ranAt: new Date().toISOString(),
        ok: true,
        steps,
      },
      e2eUpdatedAt: new Date().toISOString(),
    };

    // Keep a cumulative tx map at top-level for convenience.
    for (const [key, hash] of Object.entries(e2eTxHashes)) {
      appendTxToDeployment(updated, key, hash ?? undefined);
      if (hash === null) updated.e2eTxHashes = { ...(updated.e2eTxHashes as object), [key]: null };
    }

    writeFileSync(DEPLOYMENTS_PATH, `${JSON.stringify(updated, null, 2)}\n`);
    console.log(`[e2e] SUCCESS — wrote verified IDs and tx hashes to ${DEPLOYMENTS_PATH}`);

    // human readable summary
    console.log('[e2e] --- verified live Testnet proofs ---');
    for (const [key, hash] of Object.entries(e2eTxHashes)) {
      if (hash) console.log(`  ${key}: ${hash}`);
    }
    console.log(`  vault contract: ${session.contractIds.pullCordVault}`);
    console.log(`  safe haven: ${session.contractIds.safeHavenVault}`);
    console.log(`  token contract: ${session.contractIds.testUsdc}`);
  } catch (err) {
    e2eLog.error = err instanceof Error ? err.message : String(err);
    const updated = {
      ...existing,
      e2e: e2eLog,
      e2eFailedAt: new Date().toISOString(),
    };
    writeFileSync(DEPLOYMENTS_PATH, `${JSON.stringify(updated, null, 2)}\n`);
    throw err;
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  console.error(`[e2e] FAILED: ${err instanceof Error ? err.message : String(err)}`);
  if ((err as { stack?: string }).stack) console.error((err as { stack: string }).stack);
  process.exit(1);
});
