'use client';

export interface PowChallengePayload {
  challenge: string;
  difficulty: number;
  expiresAt: number;
  signature: string;
}

export interface PowProofPayload {
  challenge: string;
  expiresAt: number;
  signature: string;
  nonce: string;
}

// Compact pure-JS SHA-256 so the Web Worker works identically in Safari on iPad and non-HTTPS contexts.
const SHA256_JS = `
const K = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
]);
function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
function sha256(str) {
  const bytes = new TextEncoder().encode(str);
  const len = bytes.length;
  const bitLen = len * 8;
  const padLen = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  dv.setUint32(padLen - 4, bitLen >>> 0, false);
  let h0=0x6a09e667, h1=0xbb67ae85, h2=0x3c6ef372, h3=0xa54ff53a,
      h4=0x510e527f, h5=0x9b05688c, h6=0x1f83d9ab, h7=0x5be0cd19;
  const w = new Uint32Array(64);
  for (let i = 0; i < padLen; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = dv.getUint32(i + j * 4, false);
    for (let j = 16; j < 64; j++) {
      const s0 = rotr(w[j-15], 7) ^ rotr(w[j-15], 18) ^ (w[j-15] >>> 3);
      const s1 = rotr(w[j-2], 17) ^ rotr(w[j-2], 19) ^ (w[j-2] >>> 10);
      w[j] = (w[j-16] + s0 + w[j-7] + s1) >>> 0;
    }
    let a=h0, b=h1, c=h2, d=h3, e=h4, f=h5, g=h6, h=h7;
    for (let j = 0; j < 64; j++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ ((~e) & g);
      const temp1 = (h + S1 + ch + K[j] + w[j]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h=g; g=f; f=e; e=(d + temp1) >>> 0; d=c; c=b; b=a; a=(temp1 + temp2) >>> 0;
    }
    h0=(h0+a)>>>0; h1=(h1+b)>>>0; h2=(h2+c)>>>0; h3=(h3+d)>>>0;
    h4=(h4+e)>>>0; h5=(h5+f)>>>0; h6=(h6+g)>>>0; h7=(h7+h)>>>0;
  }
  const out = new Uint8Array(32);
  const odv = new DataView(out.buffer);
  odv.setUint32(0, h0, false); odv.setUint32(4, h1, false);
  odv.setUint32(8, h2, false); odv.setUint32(12, h3, false);
  odv.setUint32(16, h4, false); odv.setUint32(20, h5, false);
  odv.setUint32(24, h6, false); odv.setUint32(28, h7, false);
  return out;
}
function hasLeadingZeroBits(digest, bits) {
  let remaining = bits;
  for (let i = 0; i < digest.length && remaining > 0; i++) {
    const byte = digest[i];
    if (remaining >= 8) {
      if (byte !== 0) return false;
      remaining -= 8;
    } else {
      const mask = (0xff << (8 - remaining)) & 0xff;
      return (byte & mask) === 0;
    }
  }
  return remaining <= 0;
}
`;

const WORKER_SOURCE = `
${SHA256_JS}
self.onmessage = function(e) {
  const { challenge, difficulty } = e.data;
  const prefix = challenge + ':';
  for (let n = 0; n < 200000000; n++) {
    const digest = sha256(prefix + n);
    if (hasLeadingZeroBits(digest, difficulty)) {
      self.postMessage({ ok: true, nonce: String(n) });
      return;
    }
  }
  self.postMessage({ ok: false, error: 'Proof-of-work search exhausted' });
};
`;

async function solveWithWorker(challenge: string, difficulty: number): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const blob = new Blob([WORKER_SOURCE], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    const cleanup = () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('Security check timed out. Please try again.'));
    }, 30_000);

    worker.onmessage = (evt: MessageEvent<{ ok: boolean; nonce?: string; error?: string }>) => {
      window.clearTimeout(timeout);
      cleanup();
      if (evt.data?.ok && typeof evt.data.nonce === 'string') {
        resolve(evt.data.nonce);
      } else {
        reject(new Error(evt.data?.error || 'Security check failed. Please try again.'));
      }
    };
    worker.onerror = () => {
      window.clearTimeout(timeout);
      cleanup();
      reject(new Error('Security check worker failed.'));
    };
    worker.postMessage({ challenge, difficulty });
  });
}

async function solveOnMainThread(challenge: string, difficulty: number): Promise<string> {
  // Fallback for environments where Blob Web Workers are restricted.
  const fn = new Function(
    'challenge',
    'difficulty',
    `${SHA256_JS} return function(start, count) {
      const prefix = challenge + ':';
      for (let i = 0; i < count; i++) {
        const n = start + i;
        if (hasLeadingZeroBits(sha256(prefix + n), difficulty)) return String(n);
      }
      return null;
    };`,
  )(challenge, difficulty) as (start: number, count: number) => string | null;

  let start = 0;
  while (start < 200_000_000) {
    const found = fn(start, 2000);
    if (found !== null) return found;
    start += 2000;
    await new Promise((r) => window.setTimeout(r, 0));
  }
  throw new Error('Security check timed out. Please try again.');
}

export async function solvePowChallenge(): Promise<PowProofPayload> {
  const res = await fetch('/api/challenge', { cache: 'no-store' });
  const data = (await res.json()) as Partial<PowChallengePayload> & {
    ok?: boolean;
    message?: string;
  };
  if (!res.ok || !data.challenge || typeof data.difficulty !== 'number' || !data.signature || typeof data.expiresAt !== 'number') {
    throw new Error(data.message || 'Could not start security check. Please try again.');
  }

  let nonce: string;
  if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
    try {
      nonce = await solveWithWorker(data.challenge, data.difficulty);
    } catch {
      nonce = await solveOnMainThread(data.challenge, data.difficulty);
    }
  } else {
    nonce = await solveOnMainThread(data.challenge, data.difficulty);
  }

  return {
    challenge: data.challenge,
    expiresAt: data.expiresAt,
    signature: data.signature,
    nonce,
  };
}
