import { z } from 'zod';
import type { RelayArg } from '@/lib/pullcord/types';

const HEX_RE = /^(0x)?[0-9a-fA-F]*$/;
const ONE = BigInt(1);
const U64_MAX = (ONE << BigInt(64)) - ONE;
const I128_MIN = -(ONE << BigInt(127));
const I128_MAX = (ONE << BigInt(127)) - ONE;

const amountSchema = z.union([
  z
    .string()
    .trim()
    .regex(/^\d+(\.\d+)?$/, 'amount must be a non-negative decimal string'),
  z.number().finite().nonnegative(),
]);

const contractIdSchema = z.string().regex(/^C[A-Z2-7]{55}$/, 'invalid contract id');
const accountOrContractAddress = z
  .string()
  .regex(/^[GC][A-Z2-7]{55}$/, 'invalid Stellar address');

const u64String = z
  .string()
  .regex(/^\d+$/, 'u64 must be an integer string')
  .refine((v) => BigInt(v) <= U64_MAX, 'u64 out of range');

const i128String = z
  .string()
  .regex(/^-?\d+$/, 'i128 must be an integer string')
  .refine((v) => {
    const n = BigInt(v);
    return n >= I128_MIN && n <= I128_MAX;
  }, 'i128 out of range');

export const relayArgSchema: z.ZodType<RelayArg> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.object({ type: z.literal('address'), value: accountOrContractAddress }).strict(),
    z.object({ type: z.literal('i128'), value: i128String }).strict(),
    z.object({ type: z.literal('u64'), value: u64String }).strict(),
    z
      .object({
        type: z.literal('u32'),
        value: z.number().int().min(0).max(0xffffffff),
      })
      .strict(),
    z.object({ type: z.literal('bool'), value: z.boolean() }).strict(),
    z
      .object({
        type: z.literal('bytes'),
        value: z.string().regex(HEX_RE).max(8192, 'bytes arg too large'),
      })
      .strict(),
    z
      .object({
        type: z.literal('bytesN'),
        size: z.number().int().min(1).max(4096),
        value: z.string().regex(HEX_RE),
      })
      .strict()
      .superRefine((arg, ctx) => {
        const clean = arg.value.startsWith('0x') ? arg.value.slice(2) : arg.value;
        if (clean.length !== arg.size * 2) {
          ctx.addIssue({
            code: 'custom',
            message: `bytesN(${arg.size}) expects ${arg.size * 2} hex chars`,
          });
        }
      }),
    z
      .object({
        type: z.literal('option'),
        value: z.union([relayArgSchema, z.null()]),
      })
      .strict(),
    z
      .object({
        type: z.literal('vec'),
        items: z.array(relayArgSchema).max(64),
      })
      .strict(),
  ]),
);

export const powSubmissionSchema = z
  .object({
    challenge: z.string().regex(/^[0-9a-f]{32}$/, 'invalid proof-of-work challenge'),
    expiresAt: z.number().finite(),
    signature: z.string().min(20).max(128),
    nonce: z.string().min(1).max(64),
  })
  .strict();

export const provisionRequestSchema = z
  .object({
    hotPublicKey: z
      .union([
        z.string().regex(/^G[A-Z2-7]{55}$/, 'invalid hot Ed25519 public key'),
        z.string().regex(/^[0-9a-fA-F]{64}$/, 'invalid raw Ed25519 public key hex'),
      ])
      .optional(),
    rescuePublicKey: z
      .string()
      .regex(/^[0-9a-fA-F]{3904}$/, 'ML-DSA-65 public key must be 1952 bytes hex')
      .optional(),
    rescueSeed: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, 'ML-DSA-65 seed must be 32 bytes hex')
      .optional(),
    fastCap: amountSchema.optional(),
    dailyCap: amountSchema.optional(),
    delaySecs: z.number().int().min(10).max(86_400 * 365).optional(),
    initialSpend: amountSchema.optional(),
    pow: powSubmissionSchema.optional(),
  })
  .strict();

const relayBase = {
  sessionId: z.string().min(1).max(128).optional(),
  sessionToken: z.string().min(10).max(2048).optional(),
};

const contractCallSchema = z
  .object({
    ...relayBase,
    contractId: contractIdSchema,
    fn: z.string().regex(/^[a-z_][a-z0-9_]{0,63}$/, 'invalid contract function name'),
    args: z.array(relayArgSchema).max(16),
  })
  .strict();

const signedClassicSchema = z
  .object({
    ...relayBase,
    signedClassicXdr: z.string().min(20).max(200_000),
  })
  .strict();

export const relaySubmitSchema = z.union([signedClassicSchema, contractCallSchema]);

export const vaultStateParamsSchema = z.object({
  contractId: contractIdSchema,
});

export const vaultStateQuerySchema = z.object({
  addresses: z.string().max(4000).optional(),
});

export const createVaultRequestSchema = z
  .object({
    ownerAddress: z.string().regex(/^G[A-Z2-7]{55}$/, 'Enter a valid Stellar wallet address'),
    hotPublicKey: z.union([
      z.string().regex(/^G[A-Z2-7]{55}$/, 'Invalid device public key'),
      z.string().regex(/^[0-9a-fA-F]{64}$/, 'Invalid raw Ed25519 public key hex'),
    ]),
    rescuePublicKey: z
      .string()
      .regex(/^[0-9a-fA-F]{3904}$/, 'Rescue public key must be 1952 bytes hex'),
    fastCap: amountSchema.optional(),
    dailyCap: amountSchema.optional(),
    delaySecs: z.number().int().min(10, 'Hold time must be at least 10 seconds').max(86_400 * 365).optional(),
    allowlist: z.array(accountOrContractAddress).max(16).optional(),
    pow: powSubmissionSchema.optional(),
  })
  .strict();

export type CreateVaultRequest = z.infer<typeof createVaultRequestSchema>;
export type ProvisionRequest = z.infer<typeof provisionRequestSchema>;
export type RelaySubmitRequest = z.infer<typeof relaySubmitSchema>;
export type ContractCallRequest = z.infer<typeof contractCallSchema>;
export type SignedClassicRequest = z.infer<typeof signedClassicSchema>;

export function isContractCallRequest(req: RelaySubmitRequest): req is ContractCallRequest {
  return 'fn' in req && 'contractId' in req;
}

export function isSignedClassicRequest(req: RelaySubmitRequest): req is SignedClassicRequest {
  return 'signedClassicXdr' in req;
}

export const VAULT_METHODS = new Set([
  'spend_fast',
  'queue_transfer',
  'settle_queued',
  'pull_cord',
  'rotate_hot_key',
  'set_allowlist',
]);

export const TOKEN_METHODS = new Set(['transfer']);

export function isAllowedVaultMethod(fn: string): boolean {
  return VAULT_METHODS.has(fn);
}

export function isAllowedTokenMethod(fn: string): boolean {
  return TOKEN_METHODS.has(fn);
}

export function parseAddressList(raw: string | undefined): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const addr = part.trim();
    if (!addr) continue;
    if (!/^[GC][A-Z2-7]{55}$/.test(addr)) {
      throw new Error(`invalid address in query: ${addr}`);
    }
    if (!out.includes(addr)) out.push(addr);
  }
  return out;
}
