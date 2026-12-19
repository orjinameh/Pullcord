import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { Keypair, Networks } from '@stellar/stellar-sdk';

const here = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(here, '../../..');

// Load the repo-root .env if present. Never print or log its contents.
dotenv.config({ path: resolve(REPO_ROOT, '.env'), quiet: true });

export const RPC_URL =
  process.env.SOROBAN_RPC_URL ?? 'https://soroban-testnet.stellar.org';
export const NETWORK_PASSPHRASE =
  process.env.NETWORK_PASSPHRASE ?? Networks.TESTNET;
export const FRIENDBOT_URL = process.env.FRIENDBOT_URL ?? 'https://friendbot.stellar.org';
export const EXPLORER_BASE_URL =
  process.env.EXPLORER_BASE_URL ?? 'https://stellar.expert/explorer/testnet';
export const PORT = Number(process.env.PORT ?? 8787);
export const HOST = process.env.HOST ?? '0.0.0.0';
export const DEPLOYMENTS_PATH = resolve(REPO_ROOT, 'deployments/testnet.json');

export interface DeploymentsFile {
  network?: string;
  networkPassphrase?: string;
  rpcUrl?: string;
  testUsdcContractId?: string;
  testUsdcWasmHash?: string;
  pullCordVaultWasmHash?: string;
  [key: string]: unknown;
}

export function readDeployments(): DeploymentsFile {
  if (!existsSync(DEPLOYMENTS_PATH)) return {};
  try {
    return JSON.parse(readFileSync(DEPLOYMENTS_PATH, 'utf8')) as DeploymentsFile;
  } catch {
    return {};
  }
}

export function getTestUsdcContractId(): string | undefined {
  return process.env.TEST_USDC_CONTRACT_ID || readDeployments().testUsdcContractId;
}

export function getPullCordWasmHash(): string | undefined {
  return process.env.PULLCORD_WASM_HASH || readDeployments().pullCordVaultWasmHash;
}

export function getSponsorSecret(): string {
  const secret = process.env.SPONSOR_SECRET;
  if (!secret) {
    throw Object.assign(
      new Error(
        'SPONSOR_SECRET is not configured. Run npm run deploy:testnet with a gitignored .env sponsor key.',
      ),
      { statusCode: 503, errorCode: 'SponsorNotConfigured' },
    );
  }
  return secret;
}

export function getSponsorKeypair(): Keypair {
  try {
    return Keypair.fromSecret(getSponsorSecret());
  } catch (err) {
    if ((err as { errorCode?: string }).errorCode) throw err;
    throw Object.assign(new Error('SPONSOR_SECRET is not a valid Stellar secret key'), {
      statusCode: 503,
      errorCode: 'SponsorNotConfigured',
    });
  }
}

export function explorerTxUrl(txHash: string): string {
  return `${EXPLORER_BASE_URL.replace(/\/$/, '')}/tx/${txHash}`;
}

export function explorerContractUrl(contractId: string): string {
  return `${EXPLORER_BASE_URL.replace(/\/$/, '')}/contract/${contractId}`;
}
