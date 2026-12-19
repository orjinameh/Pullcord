import { Address, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import type { RelayArg, TxProof } from '@/lib/pullcord/types';
import { getTestUsdcContractId } from './config';
import { verifySessionToken } from './session-token';
import {
  isAllowedTokenMethod,
  isAllowedVaultMethod,
  isContractCallRequest,
  isSignedClassicRequest,
  type ContractCallRequest,
  type RelaySubmitRequest,
  type SignedClassicRequest,
} from './schemas';
import {
  invokeContract,
  invokeDirectBypass,
  parseSignedXdr,
  submitSignedClassicXdr,
} from './stellar';

function httpError(statusCode: number, errorCode: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode, errorCode });
}

function hexBytes(value: string): Uint8Array {
  const clean = value.startsWith('0x') ? value.slice(2) : value;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function relayArgToScVal(arg: RelayArg): xdr.ScVal {
  switch (arg.type) {
    case 'address':
      return new Address(arg.value).toScVal();
    case 'i128':
      return nativeToScVal(BigInt(arg.value), { type: 'i128' });
    case 'u64':
      return nativeToScVal(BigInt(arg.value), { type: 'u64' });
    case 'u32':
      return nativeToScVal(arg.value, { type: 'u32' });
    case 'bool':
      return nativeToScVal(arg.value);
    case 'bytes':
      return nativeToScVal(hexBytes(arg.value), { type: 'bytes' });
    case 'bytesN': {
      const bytes = hexBytes(arg.value);
      if (bytes.length !== arg.size) {
        throw httpError(400, 'ValidationError', `bytesN(${arg.size}) length mismatch`);
      }
      return nativeToScVal(bytes, { type: 'bytes' });
    }
    case 'option':
      return arg.value === null ? xdr.ScVal.scvVoid() : relayArgToScVal(arg.value);
    case 'vec':
      return xdr.ScVal.scvVec(arg.items.map((item) => relayArgToScVal(item)));
    default: {
      const _exhaustive: never = arg;
      throw httpError(400, 'ValidationError', `unsupported relay arg ${String(_exhaustive)}`);
    }
  }
}

export async function relayContractCall(req: ContractCallRequest): Promise<TxProof> {
  const session = verifySessionToken(req.sessionToken);
  if (req.sessionId && req.sessionId !== session.sessionId) {
    throw httpError(403, 'InvalidSessionToken', 'sessionId does not match sessionToken');
  }

  const tokenId = getTestUsdcContractId() ?? session.tokenId;
  if (req.contractId === tokenId) {
    if (session.purpose === 'vault') {
      throw httpError(
        403,
        'MethodNotAllowed',
        'Direct token transfer bypass is only available in demo sessions',
      );
    }
    if (!isAllowedTokenMethod(req.fn)) {
      throw httpError(
        403,
        'MethodNotAllowed',
        `test_usdc.${req.fn} is not allowed through the sponsor relay`,
      );
    }
    const fromArg = req.args[0];
    const toArg = req.args[1];
    const amountArg = req.args[2];
    if (
      !fromArg ||
      fromArg.type !== 'address' ||
      !toArg ||
      toArg.type !== 'address' ||
      !amountArg ||
      amountArg.type !== 'i128'
    ) {
      throw httpError(
        400,
        'ValidationError',
        'transfer expects (address from, address to, i128 amount)',
      );
    }
    if (session.tokenId !== req.contractId || session.vaultId !== fromArg.value) {
      throw httpError(
        403,
        'ContractNotProvisioned',
        'Direct token transfers are only allowed from the provisioned demo vault',
      );
    }
    return invokeDirectBypass({
      tokenId,
      vaultId: fromArg.value,
      to: toArg.value,
      amountRaw: amountArg.value,
    });
  }

  if (session.vaultId !== req.contractId) {
    throw httpError(
      403,
      'ContractNotProvisioned',
      'Only the provisioned PullCordVault contract instance is allowed',
    );
  }
  if (!isAllowedVaultMethod(req.fn)) {
    throw httpError(
      403,
      'MethodNotAllowed',
      `PullCordVault.${req.fn} is not allowed through the sponsor relay`,
    );
  }
  return invokeContract({
    contractId: req.contractId,
    fn: req.fn,
    args: req.args.map((arg) => relayArgToScVal(arg)),
  });
}

export async function relaySignedClassic(req: SignedClassicRequest): Promise<TxProof> {
  const session = verifySessionToken(req.sessionToken);
  if (req.sessionId && req.sessionId !== session.sessionId) {
    throw httpError(403, 'InvalidSessionToken', 'sessionId does not match sessionToken');
  }
  if (session.purpose === 'vault') {
    throw httpError(
      403,
      'MethodNotAllowed',
      'Signed classic envelopes are only available in demo sessions',
    );
  }
  const { inner, innerSource } = parseSignedXdr(req.signedClassicXdr);
  if (session.oldAccountPublicKey !== innerSource) {
    throw httpError(
      403,
      'AccountNotProvisioned',
      'Only the provisioned demo oldAccount may submit a signed classic envelope',
    );
  }
  const ops = inner.operations;
  if (ops.length !== 1 || ops[0].type !== 'invokeHostFunction') {
    throw httpError(
      403,
      'MethodNotAllowed',
      'Only a single invokeHostFunction operation is allowed',
    );
  }
  const tokenId = getTestUsdcContractId() ?? session.tokenId;
  const op = ops[0] as unknown as { func?: unknown };
  if (op.func && typeof op.func === 'object') {
    try {
      const func = op.func as {
        invokeContract?: () => { contractAddress: unknown; functionName: unknown };
      };
      if (typeof func.invokeContract === 'function') {
        const invoke = func.invokeContract();
        const contract = Address.fromScAddress(invoke.contractAddress as never).toString();
        const fn = String(invoke.functionName);
        if (contract !== tokenId) {
          throw httpError(
            403,
            'ContractNotProvisioned',
            'Signed classic envelope target is not test_usdc',
          );
        }
        if (!isAllowedTokenMethod(fn)) {
          throw httpError(403, 'MethodNotAllowed', `test_usdc.${fn} is not allowed`);
        }
      }
    } catch (err) {
      if ((err as { statusCode?: number }).statusCode) throw err;
    }
  }
  return submitSignedClassicXdr(req.signedClassicXdr);
}

export async function relaySubmit(req: RelaySubmitRequest): Promise<TxProof> {
  if (isContractCallRequest(req)) return relayContractCall(req);
  if (isSignedClassicRequest(req)) return relaySignedClassic(req);
  throw httpError(400, 'ValidationError', 'Invalid relay request');
}
