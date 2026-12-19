/**
 * Builds both Soroban WASMs, installs them on Testnet, deploys a fresh tUSDC
 * token with the sponsor as admin, and writes public deployment metadata to
 * deployments/testnet.json. Never writes or prints the sponsor secret.
 *
 * Run: npm run deploy:testnet
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Address, nativeToScVal } from '@stellar/stellar-sdk';
import {
  DEPLOYMENTS_PATH,
  EXPLORER_BASE_URL,
  NETWORK_PASSPHRASE,
  RPC_URL,
  explorerTxUrl,
  getSponsorKeypair,
} from '../apps/api/src/config.js';
import {
  createContractFromWasmHash,
  ensureSponsorFunded,
  server,
  uploadWasm,
} from '../apps/api/src/stellar.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function readWasm(name: string): Uint8Array {
  const path = resolve(root, `target/wasm32v1-none/release/${name}.wasm`);
  if (!existsSync(path)) {
    throw new Error(`Missing ${path}; run ./scripts/build.sh first`);
  }
  return readFileSync(path);
}

async function ensureWasmInstalled(
  wasm: Uint8Array,
  wasmHash: string,
  label: string,
): Promise<{ txHash?: string; reused: boolean; ledger?: number }> {
  try {
    await server.getContractWasmByHash(wasmHash);
    console.log(`[deploy] ${label} WASM already installed (${wasmHash})`);
    return { reused: true };
  } catch {
    // Not installed yet; upload it below.
  }
  const proof = await uploadWasm(wasm);
  if (!proof.ok) {
    throw new Error(`Failed to install ${label} WASM: ${proof.errorCode ?? 'unknown'} ${proof.errorMessage ?? ''}`);
  }
  console.log(`[deploy] installed ${label} WASM in ${proof.txHash}`);
  return { txHash: proof.txHash, ledger: proof.ledger, reused: false };
}

async function main() {
  console.log('[deploy] building both contracts with stellar contract build...');
  execFileSync('bash', [resolve(root, 'scripts/build.sh')], {
    cwd: root,
    stdio: 'inherit',
  });

  const testWasm = readWasm('test_usdc');
  const vaultWasm = readWasm('pullcord_vault');
  const testWasmHash = sha256Hex(testWasm);
  const vaultWasmHash = sha256Hex(vaultWasm);

  const sponsor = getSponsorKeypair();
  await ensureSponsorFunded();
  console.log(`[deploy] sponsor ${sponsor.publicKey()} funded on Testnet`);

  const testInstall = await ensureWasmInstalled(testWasm, testWasmHash, 'test_usdc');
  const vaultInstall = await ensureWasmInstalled(vaultWasm, vaultWasmHash, 'pullcord_vault');

  // Deploy a fresh tUSDC token with the sponsor as admin.
  const salt = createHash('sha256')
    .update(`test-usdc:${sponsor.publicKey()}:${Date.now()}:${Math.random()}`)
    .digest();
  const deployToken = await createContractFromWasmHash({
    wasmHash: testWasmHash,
    salt,
    constructorArgs: [new Address(sponsor.publicKey()).toScVal()],
    source: sponsor,
  });
  if (!deployToken.ok) {
    throw new Error(
      `Failed to deploy test_usdc: ${deployToken.errorCode ?? 'unknown'} ${deployToken.errorMessage ?? ''}`,
    );
  }
  const testUsdcContractId = deployToken.contractId;
  console.log(`[deploy] test_usdc contract: ${testUsdcContractId}`);

  // Sanity-check the token metadata before writing deployment metadata.
  const decimals = await server.queryContract<number>(
    testUsdcContractId,
    'decimals',
    null,
    NETWORK_PASSPHRASE,
  );
  const symbol = await server.queryContract<string>(
    testUsdcContractId,
    'symbol',
    null,
    NETWORK_PASSPHRASE,
  );

  let protocolVersion = 'unknown';
  try {
    protocolVersion = String((await server.getLatestLedger()).protocolVersion);
  } catch {
    // metadata only
  }

  const deployment = {
    network: 'testnet',
    networkPassphrase: NETWORK_PASSPHRASE,
    rpcUrl: RPC_URL,
    explorerBaseUrl: EXPLORER_BASE_URL,
    protocolVersion,
    sponsorPublicKey: sponsor.publicKey(),
    testUsdcContractId,
    testUsdcWasmHash: testWasmHash,
    pullCordVaultWasmHash: vaultWasmHash,
    token: {
      symbol: symbol.result,
      decimals: decimals.result,
    },
    deployTxs: {
      uploadTestUsdcWasm: testInstall.txHash ?? null,
      uploadPullCordVaultWasm: vaultInstall.txHash ?? null,
      deployTestUsdc: deployToken.txHash ?? null,
    },
    deployExplorerUrls: {
      uploadTestUsdcWasm: testInstall.txHash ? explorerTxUrl(testInstall.txHash) : null,
      uploadPullCordVaultWasm: vaultInstall.txHash ? explorerTxUrl(vaultInstall.txHash) : null,
      deployTestUsdc: deployToken.txHash ? explorerTxUrl(deployToken.txHash) : null,
      testUsdcContract: `${EXPLORER_BASE_URL.replace(/\/$/, '')}/contract/${testUsdcContractId}`,
    },
    deployedAt: new Date().toISOString(),
    e2e: null,
  };

  mkdirSync(dirname(DEPLOYMENTS_PATH), { recursive: true });
  writeFileSync(DEPLOYMENTS_PATH, `${JSON.stringify(deployment, null, 2)}\n`);
  console.log(`[deploy] wrote ${DEPLOYMENTS_PATH}`);
  console.log('[deploy] next: npm run e2e:testnet');
}

main().catch((err) => {
  console.error(`[deploy] FAILED: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
