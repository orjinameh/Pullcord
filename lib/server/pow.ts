import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { POW_DIFFICULTY_BITS, getSponsorSecret } from './config';

export const POW_TTL_MS = 2 * 60 * 1000; // 2 minutes

export interface PowChallenge {
  challenge: string;
  difficulty: number;
  expiresAt: number;
  signature: string;
}

export interface PowSubmission {
  challenge: string;
  expiresAt: number;
  signature: string;
  nonce: string;
}

const usedChallenges = new Map<string, number>();

function derivePowKey(): Buffer {
  const secret = getSponsorSecret();
  return createHash('sha256')
    .update('pullcord-pow-hmac-v1:')
    .update(secret)
    .digest();
}

function signPayload(challenge: string, difficulty: number, expiresAt: number): string {
  const key = derivePowKey();
  return createHmac('sha256', key)
    .update(`${challenge}:${difficulty}:${expiresAt}`)
    .digest('base64url');
}

function pruneUsedChallenges(now: number): void {
  if (usedChallenges.size < 2000) return;
  for (const [key, exp] of usedChallenges) {
    if (now > exp) usedChallenges.delete(key);
  }
}

export function issuePowChallenge(): PowChallenge {
  const challenge = randomBytes(16).toString('hex');
  const difficulty = POW_DIFFICULTY_BITS;
  const expiresAt = Date.now() + POW_TTL_MS;
  const signature = signPayload(challenge, difficulty, expiresAt);
  return { challenge, difficulty, expiresAt, signature };
}

export function hasLeadingZeroBits(digest: Uint8Array, bits: number): boolean {
  let remaining = bits;
  for (let i = 0; i < digest.length && remaining > 0; i++) {
    const byte = digest[i];
    if (remaining >= 8) {
      if (byte !== 0) return false;
      remaining -= 8;
    } else {
      const mask = 0xff << (8 - remaining);
      return (byte & mask) === 0;
    }
  }
  return remaining <= 0;
}

export function verifyPowSubmission(
  pow: PowSubmission | undefined,
): { ok: true } | { ok: false; status: number; errorCode: string; message: string } {
  if (!pow || typeof pow !== 'object') {
    return {
      ok: false,
      status: 400,
      errorCode: 'PoWRequired',
      message: 'Security check required. Please refresh and try again.',
    };
  }
  const { challenge, expiresAt, signature, nonce } = pow;
  if (
    typeof challenge !== 'string' ||
    !/^[0-9a-f]{32}$/.test(challenge) ||
    typeof expiresAt !== 'number' ||
    !Number.isFinite(expiresAt) ||
    typeof signature !== 'string' ||
    signature.length < 20 ||
    signature.length > 128 ||
    typeof nonce !== 'string' ||
    nonce.length < 1 ||
    nonce.length > 64
  ) {
    return {
      ok: false,
      status: 400,
      errorCode: 'InvalidPoW',
      message: 'Security check data was invalid. Please try again.',
    };
  }

  const now = Date.now();
  if (now > expiresAt) {
    return {
      ok: false,
      status: 400,
      errorCode: 'PoWExpired',
      message: 'Security check expired. Please try again.',
    };
  }
  if (expiresAt > now + POW_TTL_MS + 10_000) {
    return {
      ok: false,
      status: 400,
      errorCode: 'InvalidPoW',
      message: 'Security check timestamp was invalid. Please try again.',
    };
  }

  const difficulty = POW_DIFFICULTY_BITS;
  const expectedSig = signPayload(challenge, difficulty, expiresAt);
  let expectedBuf: Buffer;
  let actualBuf: Buffer;
  try {
    expectedBuf = Buffer.from(expectedSig, 'base64url');
    actualBuf = Buffer.from(signature, 'base64url');
  } catch {
    return {
      ok: false,
      status: 400,
      errorCode: 'InvalidPoW',
      message: 'Security check signature was malformed. Please try again.',
    };
  }
  if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
    return {
      ok: false,
      status: 400,
      errorCode: 'InvalidPoW',
      message: 'Security check signature verification failed. Please try again.',
    };
  }

  pruneUsedChallenges(now);
  const prevExp = usedChallenges.get(challenge);
  if (prevExp && prevExp >= now) {
    return {
      ok: false,
      status: 400,
      errorCode: 'PoWReplayed',
      message: 'Security check was already used. Please try again.',
    };
  }

  const digest = createHash('sha256')
    .update(`${challenge}:${nonce}`)
    .digest();
  if (!hasLeadingZeroBits(digest, difficulty)) {
    return {
      ok: false,
      status: 400,
      errorCode: 'InvalidPoW',
      message: 'Security check solution did not meet difficulty. Please try again.',
    };
  }

  usedChallenges.set(challenge, expiresAt);
  return { ok: true };
}
