import { SPONSOR_MAX_TX_PER_DAY, getUpstashConfig } from './config';

export interface LimitCheckResult {
  allowed: boolean;
  retryAfterSecs: number;
  remaining: number;
}

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();
let warnedInMemory = false;

function warnOnceIfInMemory(): void {
  if (warnedInMemory) return;
  if (!getUpstashConfig()) {
    warnedInMemory = true;
    console.warn(
      '[pullcord] UPSTASH_REDIS_REST_URL/TOKEN not set; using in-memory rate limits and daily tx counter.',
    );
  }
}

function pruneMemoryBuckets(now: number): void {
  if (memoryBuckets.size < 5000) return;
  for (const [k, v] of memoryBuckets) {
    if (now >= v.resetAt) memoryBuckets.delete(k);
  }
}

function memoryCheckAndIncrement(
  key: string,
  windowMs: number,
  max: number,
): LimitCheckResult {
  const now = Date.now();
  const bucket = memoryBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowMs });
    pruneMemoryBuckets(now);
    return {
      allowed: true,
      retryAfterSecs: Math.ceil(windowMs / 1000),
      remaining: Math.max(0, max - 1),
    };
  }
  if (bucket.count >= max) {
    return {
      allowed: false,
      retryAfterSecs: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
      remaining: 0,
    };
  }
  bucket.count += 1;
  return {
    allowed: true,
    retryAfterSecs: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    remaining: Math.max(0, max - bucket.count),
  };
}

async function upstashIncrement(
  key: string,
  windowSecs: number,
  max: number,
): Promise<LimitCheckResult | null> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.url}/pipeline`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${cfg.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', key],
        ['TTL', key],
      ]),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`Upstash HTTP ${res.status}`);
    const results = (await res.json()) as Array<{ result?: number }>;
    const count = Number(results[0]?.result ?? 1);
    let ttl = Number(results[1]?.result ?? -1);
    if (ttl < 0 || count === 1) {
      await fetch(`${cfg.url}/expire/${encodeURIComponent(key)}/${windowSecs}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${cfg.token}` },
        cache: 'no-store',
      });
      ttl = windowSecs;
    }
    return {
      allowed: count <= max,
      retryAfterSecs: Math.max(1, ttl > 0 ? ttl : windowSecs),
      remaining: Math.max(0, max - count),
    };
  } catch (err) {
    console.warn('[pullcord] Upstash limiter failed (falling back to memory):', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function checkRateLimit(
  namespace: string,
  subject: string,
  windowSecs: number,
  max: number,
): Promise<LimitCheckResult> {
  warnOnceIfInMemory();
  const key = `pullcord:rl:${namespace}:${subject}`;
  const upstash = await upstashIncrement(key, windowSecs, max);
  if (upstash) return upstash;
  return memoryCheckAndIncrement(key, windowSecs * 1000, max);
}

function secondsUntilUtcMidnight(): number {
  const now = new Date();
  const tomorrow = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
  );
  return Math.max(60, Math.ceil((tomorrow - now.getTime()) / 1000));
}

export async function checkDailySponsoredTxBudget(): Promise<LimitCheckResult> {
  warnOnceIfInMemory();
  const day = new Date().toISOString().slice(0, 10);
  const windowSecs = secondsUntilUtcMidnight();
  const key = `pullcord:daily-tx:${day}`;
  const upstash = await upstashIncrement(key, windowSecs, SPONSOR_MAX_TX_PER_DAY);
  if (upstash) return upstash;
  return memoryCheckAndIncrement(key, windowSecs * 1000, SPONSOR_MAX_TX_PER_DAY);
}

export function formatRetryHint(retryAfterSecs: number): string {
  if (retryAfterSecs < 60) return `${retryAfterSecs} second${retryAfterSecs === 1 ? '' : 's'}`;
  const mins = Math.ceil(retryAfterSecs / 60);
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'}`;
  const hrs = Math.ceil(mins / 60);
  return `${hrs} hour${hrs === 1 ? '' : 's'}`;
}

export function rateLimitResponse(message: string, retryAfterSecs: number): Response {
  const hint = formatRetryHint(retryAfterSecs);
  return Response.json(
    {
      ok: false,
      errorCode: 'RateLimited',
      retryAfterSecs,
      message: `${message} Try again in about ${hint}.`,
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(Math.max(1, Math.ceil(retryAfterSecs))),
      },
    },
  );
}
