import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { ZodError, type ZodType } from 'zod';
import {
  RPC_URL,
  getPullCordWasmHash,
  getTestUsdcContractId,
} from './config.js';
import { provisionDemoSession } from './provision.js';
import { relaySubmit } from './relay.js';
import {
  parseAddressList,
  provisionRequestSchema,
  relaySubmitSchema,
  vaultStateParamsSchema,
  vaultStateQuerySchema,
} from './schemas.js';
import { getVaultState, server as rpcServer } from './stellar.js';

export interface RateLimiter {
  allow(key: string): boolean;
  reset(): void;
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
    reset() {
      buckets.clear();
    },
  };
}

function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) {
    throw Object.assign(new Error('Request validation failed'), {
      statusCode: 400,
      errorCode: 'ValidationError',
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
  }
  return parsed.data;
}

let cachedProtocolVersion: { value: string; expiresAt: number } | undefined;

async function getProtocolVersion(): Promise<string> {
  if (cachedProtocolVersion && cachedProtocolVersion.expiresAt > Date.now()) {
    return cachedProtocolVersion.value;
  }
  try {
    const latest = await rpcServer.getLatestLedger();
    const value = String(latest.protocolVersion ?? 'unknown');
    cachedProtocolVersion = { value, expiresAt: Date.now() + 15_000 };
    return value;
  } catch {
    return cachedProtocolVersion?.value ?? 'unknown';
  }
}

export interface BuildAppOptions {
  rateLimit?: boolean;
  generalLimitPerMinute?: number;
  strictLimitPerMinute?: number;
}

export function buildApp(opts: BuildAppOptions = {}): FastifyInstance {
  const app = Fastify({
    logger: false,
    bodyLimit: 256 * 1024,
  });

  const generalLimiter = createRateLimiter(60_000, opts.generalLimitPerMinute ?? 240);
  const strictLimiter = createRateLimiter(60_000, opts.strictLimitPerMinute ?? 40);

  app.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    reply.header('access-control-allow-origin', '*');
    reply.header('access-control-allow-methods', 'GET,POST,OPTIONS');
    reply.header('access-control-allow-headers', 'content-type');
    reply.header('access-control-max-age', '86400');
    if (request.method === 'OPTIONS') {
      reply.code(204).send();
      return reply;
    }
    if (opts.rateLimit !== false && request.url.startsWith('/api/')) {
      const ip = request.ip || 'unknown';
      const isStrict =
        request.url.startsWith('/api/relay/') ||
        request.url.startsWith('/api/demo/provision');
      const limiter = isStrict ? strictLimiter : generalLimiter;
      if (!limiter.allow(ip)) {
        reply.code(429).send({
          ok: false,
          errorCode: 'RateLimited',
          message: 'Rate limit exceeded for this IP. Try again shortly.',
        });
        return reply;
      }
    }
    return undefined;
  });

  app.setErrorHandler((error, _request, reply) => {
    const statusCode =
      typeof (error as { statusCode?: unknown }).statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : error instanceof ZodError
          ? 400
          : 500;
    const errorCode =
      (error as { errorCode?: string }).errorCode ??
      (error instanceof ZodError ? 'ValidationError' : statusCode === 500 ? 'InternalError' : 'RequestError');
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
    const issues = (error as { issues?: unknown }).issues;
    if (issues) body.issues = issues;
    reply.code(statusCode).send(body);
  });

  app.get('/api/health', async () => {
    return {
      ok: true,
      network: 'testnet',
      protocolVersion: await getProtocolVersion(),
      rpcUrl: RPC_URL,
      contractIds: {
        testUsdc: getTestUsdcContractId() ?? '',
        pullCordWasmHash: getPullCordWasmHash() ?? '',
      },
    };
  });

  app.post('/api/demo/provision', async (request) => {
    const input = parseBody(provisionRequestSchema, request.body);
    return provisionDemoSession(input);
  });

  app.post('/api/relay/submit', async (request) => {
    const input = parseBody(relaySubmitSchema, request.body);
    return relaySubmit(input);
  });

  app.get('/api/vault/:contractId/state', async (request) => {
    const params = vaultStateParamsSchema.safeParse(request.params);
    if (!params.success) {
      throw Object.assign(new Error('Invalid contractId route parameter'), {
        statusCode: 400,
        errorCode: 'ValidationError',
      });
    }
    const query = vaultStateQuerySchema.safeParse(request.query ?? {});
    if (!query.success) {
      throw Object.assign(new Error('Invalid state query'), {
        statusCode: 400,
        errorCode: 'ValidationError',
      });
    }
    let addresses: string[];
    try {
      addresses = parseAddressList(query.data.addresses);
    } catch (err) {
      throw Object.assign(new Error(err instanceof Error ? err.message : 'Invalid addresses'), {
        statusCode: 400,
        errorCode: 'ValidationError',
      });
    }
    return getVaultState(params.data.contractId, addresses);
  });

  return app;
}
