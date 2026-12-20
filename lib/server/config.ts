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

export const MAX_SPONSORED_FEE_STROOPS = BigInt(
  process.env.MAX_SPONSORED_FEE_STROOPS || '5000000',
);

export const FAUCET_MINT_CAP = (() => {
  const raw = Number(process.env.FAUCET_MINT_CAP || '100');
  return Number.isFinite(raw) && raw > 0 ? Math.min(raw, 500) : 100;
})();

export const FAUCET_RATE_LIMIT_PER_HOUR = (() => {
  const raw = Number(process.env.FAUCET_RATE_LIMIT_PER_HOUR || '3');
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 3;
})();

export const VAULT_CREATE_RATE_LIMIT_PER_HOUR = (() => {
  const raw = Number(process.env.VAULT_CREATE_RATE_LIMIT_PER_HOUR || '5');
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 5;
})();

export const HORIZON_URL =
  process.env.HORIZON_URL || 'https://horizon-testnet.stellar.org';

export const SPONSOR_MIN_BALANCE_XLM = (() => {
  const raw = Number(process.env.SPONSOR_MIN_BALANCE_XLM || '200');
  return Number.isFinite(raw) && raw >= 0 ? raw : 200;
})();

export const POW_DIFFICULTY_BITS = (() => {
  const raw = Number(process.env.POW_DIFFICULTY_BITS || '18');
  return Number.isFinite(raw) && raw >= 8 && raw <= 26 ? Math.floor(raw) : 18;
})();

export const SPONSOR_MAX_TX_PER_DAY = (() => {
  const raw = Number(process.env.SPONSOR_MAX_TX_PER_DAY || '2000');
  return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 2000;
})();

export function getUpstashConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  if (!/^https:\/\//i.test(url)) return null;
  return { url: url.replace(/\/$/, ''), token };
}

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
