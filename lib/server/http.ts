import { FAUCET_RATE_LIMIT_PER_HOUR, VAULT_CREATE_RATE_LIMIT_PER_HOUR } from './config';

export interface RateLimiter {
  allow(key: string): boolean;
}

export function createRateLimiter(windowMs: number, max: number): RateLimiter {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return {
    allow(key: string): boolean {
      const now = Date.now();
      const bucket = buckets.get(key);
      if (!bucket || now >= bucket.resetAt) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        if (buckets.size > 5000) {
          for (const [k, v] of buckets) {
            if (now >= v.resetAt) buckets.delete(k);
          }
        }
        return true;
      }
      if (bucket.count >= max) return false;
      bucket.count += 1;
      return true;
    },
  };
}

export const generalLimiter = createRateLimiter(60_000, 240);
export const strictLimiter = createRateLimiter(60_000, 40);
export const faucetIpLimiter = createRateLimiter(3_600_000, FAUCET_RATE_LIMIT_PER_HOUR * 2);
export const faucetAddressLimiter = createRateLimiter(3_600_000, FAUCET_RATE_LIMIT_PER_HOUR);
export const vaultCreateIpLimiter = createRateLimiter(3_600_000, VAULT_CREATE_RATE_LIMIT_PER_HOUR * 2);
export const vaultCreateAddressLimiter = createRateLimiter(3_600_000, VAULT_CREATE_RATE_LIMIT_PER_HOUR);
export const friendbotIpLimiter = createRateLimiter(3_600_000, 10);
export const friendbotAddressLimiter = createRateLimiter(3_600_000, 5);

export function clientIpFromRequest(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return req.headers.get('x-real-ip') || 'unknown';
}

export function errorJsonResponse(error: unknown): Response {
  const statusCode =
    typeof (error as { statusCode?: unknown })?.statusCode === 'number'
      ? (error as { statusCode: number }).statusCode
      : 500;
  const errorCode =
    (error as { errorCode?: string })?.errorCode ??
    (statusCode === 500 ? 'InternalError' : 'RequestError');
  const message =
    statusCode >= 500 && errorCode === 'InternalError'
      ? 'Internal server error'
      : error instanceof Error
        ? error.message
        : String(error);
  const body: Record<string, unknown> = {
    ok: false,
    errorCode,
    message,
  };
  const issues = (error as { issues?: unknown })?.issues;
  if (issues) body.issues = issues;
  return Response.json(body, { status: statusCode });
}
