import { describe, expect, it } from 'vitest';
import {
  isAllowedTokenMethod,
  isAllowedVaultMethod,
  parseAddressList,
  provisionRequestSchema,
  relayArgSchema,
  relaySubmitSchema,
} from '../src/schemas.js';
import { friendbotBackoffMs, parseContractError, proofFromSimulationError } from '../src/stellar.js';
import { createRateLimiter } from '../src/app.js';

const CONTRACT = 'CB3XO53XO53XO53XO53XO53XO53XO53XO53XO53XO53XO53XO53XOJMC';
const TOKEN = 'CAIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRDB3V';
const ACCOUNT = 'GARCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCEIRCFRVX';

describe('provision request validation', () => {
  it('accepts an empty request and valid overrides', () => {
    expect(provisionRequestSchema.safeParse({}).success).toBe(true);
    const parsed = provisionRequestSchema.safeParse({
      fastCap: '100',
      dailyCap: '250',
      delaySecs: 60,
      initialSpend: '15',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects malformed keys, negative caps, short delays, and unknown fields', () => {
    expect(provisionRequestSchema.safeParse({ hotPublicKey: 'not-a-key' }).success).toBe(false);
    expect(provisionRequestSchema.safeParse({ rescuePublicKey: 'abcd' }).success).toBe(false);
    expect(provisionRequestSchema.safeParse({ rescueSeed: 'aa' }).success).toBe(false);
    expect(provisionRequestSchema.safeParse({ fastCap: '-1' }).success).toBe(false);
    expect(provisionRequestSchema.safeParse({ fastCap: '1.2.3' }).success).toBe(false);
    expect(provisionRequestSchema.safeParse({ delaySecs: 5 }).success).toBe(false);
    expect(provisionRequestSchema.safeParse({ delaySecs: 1.5 }).success).toBe(false);
    expect(provisionRequestSchema.safeParse({ extra: true }).success).toBe(false);
  });
});

describe('relay argument validation', () => {
  it('accepts all supported relay value types including nested option/vec', () => {
    const arg = {
      type: 'vec',
      items: [
        { type: 'address', value: CONTRACT },
        { type: 'i128', value: '150000000' },
        { type: 'u64', value: '7' },
        { type: 'bool', value: true },
        { type: 'bytesN', size: 64, value: 'ab'.repeat(64) },
        { type: 'option', value: { type: 'u64', value: '1' } },
        { type: 'option', value: null },
      ],
    };
    expect(relayArgSchema.safeParse(arg).success).toBe(true);
  });

  it('rejects invalid addresses, byte lengths, integer ranges, and unknown types', () => {
    expect(relayArgSchema.safeParse({ type: 'address', value: 'BAD' }).success).toBe(false);
    expect(
      relayArgSchema.safeParse({ type: 'bytesN', size: 64, value: 'ab'.repeat(63) }).success,
    ).toBe(false);
    expect(relayArgSchema.safeParse({ type: 'u64', value: (2n ** 64n).toString() }).success).toBe(
      false,
    );
    expect(
      relayArgSchema.safeParse({ type: 'i128', value: (2n ** 127n).toString() }).success,
    ).toBe(false);
    expect(relayArgSchema.safeParse({ type: 'u64', value: '-1' }).success).toBe(false);
    expect(relayArgSchema.safeParse({ type: 'mystery', value: '1' }).success).toBe(false);
  });
});

describe('relay submit request validation', () => {
  it('accepts a whitelisted-shaped contract call', () => {
    const res = relaySubmitSchema.safeParse({
      contractId: TOKEN,
      fn: 'transfer',
      args: [
        { type: 'address', value: CONTRACT },
        { type: 'address', value: ACCOUNT },
        { type: 'i128', value: '45000000000' },
      ],
    });
    expect(res.success).toBe(true);
  });

  it('accepts a signed classic envelope payload', () => {
    const res = relaySubmitSchema.safeParse({
      signedClassicXdr: 'AAAAAgAAAAMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==',
    });
    expect(res.success).toBe(true);
  });

  it('rejects malformed contract IDs, function names, ambiguous payloads, and oversize arg lists', () => {
    expect(
      relaySubmitSchema.safeParse({
        contractId: 'INVALID',
        fn: 'transfer',
        args: [],
      }).success,
    ).toBe(false);
    expect(
      relaySubmitSchema.safeParse({
        contractId: CONTRACT,
        fn: 'Transfer!',
        args: [],
      }).success,
    ).toBe(false);
    expect(
      relaySubmitSchema.safeParse({
        contractId: CONTRACT,
        fn: 'transfer',
        args: [],
        signedClassicXdr: 'AAAAAgAAAAMAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==',
      }).success,
    ).toBe(false);
    expect(
      relaySubmitSchema.safeParse({
        contractId: CONTRACT,
        fn: 'pull_cord',
        args: Array.from({ length: 17 }, () => ({ type: 'bool', value: true })),
      }).success,
    ).toBe(false);
  });
});

describe('guardrails and error decoding', () => {
  it('enforces method whitelists', () => {
    expect(isAllowedVaultMethod('pull_cord')).toBe(true);
    expect(isAllowedVaultMethod('init')).toBe(false);
    expect(isAllowedVaultMethod('__check_auth')).toBe(false);
    expect(isAllowedTokenMethod('transfer')).toBe(true);
    expect(isAllowedTokenMethod('mint')).toBe(false);
  });

  it('parses query address lists and rejects invalid entries', () => {
    expect(parseAddressList(`${CONTRACT}, ${ACCOUNT},${CONTRACT}`)).toEqual([
      CONTRACT,
      ACCOUNT,
    ]);
    expect(parseAddressList(undefined)).toEqual([]);
    expect(() => parseAddressList('not-an-address')).toThrow();
  });

  it('decodes Soroban contract error codes and simulation errors', () => {
    expect(parseContractError('HostError: Error(Contract, #11)')).toEqual({
      code: 11,
      errorCode: 'DirectAuthForbidden',
    });
    expect(parseContractError('HostError: Error(Contract, #2)')).toEqual({
      code: 2,
      errorCode: 'HotKeyRevoked',
    });
    const proof = proofFromSimulationError('HostError: Error(Contract, #6)');
    expect(proof.ok).toBe(false);
    expect(proof.errorCode).toBe('ExceedsFastLane');
    expect(proof.status).toBe('SIMULATION_FAILED');
    expect(proof.txHash).toBeUndefined();
  });

  it('uses exponential Friendbot backoff starting at 1s (max 3 retries)', () => {
    expect([0, 1, 2].map(friendbotBackoffMs)).toEqual([1000, 2000, 4000]);
  });

  it('rate limits per key and resets after window', async () => {
    const limiter = createRateLimiter(30, 2);
    expect(limiter.allow('ip-a')).toBe(true);
    expect(limiter.allow('ip-a')).toBe(true);
    expect(limiter.allow('ip-a')).toBe(false);
    expect(limiter.allow('ip-b')).toBe(true);
    await new Promise((r) => setTimeout(r, 40));
    expect(limiter.allow('ip-a')).toBe(true);
  });
});
