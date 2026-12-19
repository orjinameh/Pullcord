import { Keypair, Networks } from '@stellar/stellar-sdk';
import { TESTNET_DEPLOYMENT } from '@/lib/deployments';

export const RPC_URL =
  process.env.NEXT_PUBLIC_RPC_URL ||
  process.env.SOROBAN_RPC_URL ||
  TESTNET_DEPLOYMENT.rpcUrl ||
  'https://soroban-testnet.stellar.org';

export const NETWORK_PASSPHRASE =
  process.env.NEXT_PUBLIC_NETWORK_PASSPHRASE ||
  process.env.NETWORK_PASSPHRASE ||
  TESTNET_DEPLOYMENT.networkPassphrase ||
  Networks.TESTNET;

export const FRIENDBOT_URL =
  process.env.FRIENDBOT_URL || 'https://friendbot.stellar.org';

export const EXPLORER_BASE_URL =
  process.env.EXPLORER_BASE_URL ||
  TESTNET_DEPLOYMENT.explorerBaseUrl ||
  'https://stellar.expert/explorer/testnet';

export function getTestUsdcContractId(): string | undefined {
  return process.env.TEST_USDC_CONTRACT_ID || TESTNET_DEPLOYMENT.testUsdcContractId;
}

export function getPullCordWasmHash(): string | undefined {
  return process.env.PULLCORD_WASM_HASH || TESTNET_DEPLOYMENT.pullCordVaultWasmHash;
}

export function isSponsorConfigured(): boolean {
  const secret = process.env.SPONSOR_SECRET;
  if (!secret || secret.trim().length === 0) return false;
  try {
    Keypair.fromSecret(secret.trim());
    return true;
  } catch {
    return false;
  }
}

export function getSponsorSecret(): string {
  const secret = process.env.SPONSOR_SECRET?.trim();
  if (!secret) {
    throw Object.assign(
      new Error(
        'SPONSOR_SECRET is not configured on the server. Running in Verified Replay mode until a sponsor key is added.',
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
