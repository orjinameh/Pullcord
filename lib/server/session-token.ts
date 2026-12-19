import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { getSponsorSecret } from './config';

export interface SessionTokenPayload {
  purpose?: 'demo' | 'vault';
  sessionId: string;
  vaultId: string;
  safeHavenId: string;
  tokenId: string;
  oldAccountPublicKey: string;
  thiefAddress: string;
}

const CONTRACT_RE = /^C[A-Z2-7]{55}$/;
const ACCOUNT_RE = /^G[A-Z2-7]{55}$/;

function deriveSigningKey(): Buffer {
  const secret = getSponsorSecret();
  return createHash('sha256')
    .update('pullcord-session-hmac-v1:')
    .update(secret)
    .digest();
}

function isValidPayload(value: unknown): value is SessionTokenPayload {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return (
    (p.purpose === undefined || p.purpose === 'demo' || p.purpose === 'vault') &&
    typeof p.sessionId === 'string' &&
    p.sessionId.length > 0 &&
    p.sessionId.length <= 128 &&
    typeof p.vaultId === 'string' &&
    CONTRACT_RE.test(p.vaultId) &&
    typeof p.safeHavenId === 'string' &&
    CONTRACT_RE.test(p.safeHavenId) &&
    typeof p.tokenId === 'string' &&
    CONTRACT_RE.test(p.tokenId) &&
    typeof p.oldAccountPublicKey === 'string' &&
    ACCOUNT_RE.test(p.oldAccountPublicKey) &&
    typeof p.thiefAddress === 'string' &&
    ACCOUNT_RE.test(p.thiefAddress)
  );
}

export function signSessionToken(payload: SessionTokenPayload): string {
  const key = deriveSigningKey();
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = createHmac('sha256', key)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function signVaultRelayToken(params: {
  sessionId: string;
  vaultId: string;
  tokenId: string;
  ownerAddress: string;
}): string {
  return signSessionToken({
    purpose: 'vault',
    sessionId: params.sessionId,
    vaultId: params.vaultId,
    safeHavenId: params.vaultId,
    tokenId: params.tokenId,
    oldAccountPublicKey: params.ownerAddress,
    thiefAddress: params.ownerAddress,
  });
}

export function verifySessionToken(token: string | undefined): SessionTokenPayload {
  if (!token || typeof token !== 'string') {
    throw Object.assign(
      new Error('Missing sessionToken. Provision a fresh demo session first.'),
      { statusCode: 403, errorCode: 'InvalidSessionToken' },
    );
  }
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw Object.assign(new Error('Malformed sessionToken'), {
      statusCode: 403,
      errorCode: 'InvalidSessionToken',
    });
  }
  const [encodedPayload, encodedSig] = parts;
  const key = deriveSigningKey();
  const expectedSig = createHmac('sha256', key).update(encodedPayload).digest();
  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(encodedSig, 'base64url');
  } catch {
    throw Object.assign(new Error('Invalid sessionToken encoding'), {
      statusCode: 403,
      errorCode: 'InvalidSessionToken',
    });
  }
  if (expectedSig.length !== actualSig.length || !timingSafeEqual(expectedSig, actualSig)) {
    throw Object.assign(new Error('sessionToken signature verification failed'), {
      statusCode: 403,
      errorCode: 'InvalidSessionToken',
    });
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    throw Object.assign(new Error('Invalid sessionToken payload'), {
      statusCode: 403,
      errorCode: 'InvalidSessionToken',
    });
  }
  if (!isValidPayload(parsed)) {
    throw Object.assign(new Error('sessionToken payload fields are invalid'), {
      statusCode: 403,
      errorCode: 'InvalidSessionToken',
    });
  }
  return parsed;
}
