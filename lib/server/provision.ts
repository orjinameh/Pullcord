import { randomBytes, randomUUID } from 'node:crypto';
import { Keypair, Operation, StrKey, xdr, nativeToScVal, Address } from '@stellar/stellar-sdk';
import {
  bytesToHex,
  computeRescueFingerprint,
  formatTokenAmount,
  generateHotKeypair,
  generateRescueKeypair,
  hexToBytes,
  parseTokenAmount,
  rescueKeypairFromSeed,
  signHotAction,
} from '@/lib/pullcord/crypto';
import type {
  DemoSession,
  DigestParams,
  HotKeypair,
  RescueKeypair,
} from '@/lib/pullcord/types';
import {
  EXPLORER_BASE_URL,
  NETWORK_PASSPHRASE,
  RPC_URL,
  explorerTxUrl,
  getPullCordWasmHash,
  getTestUsdcContractId,
} from './config';
import { signSessionToken } from './session-token';
import {
  createContractFromWasmHash,
  invokeContract,
  submitClassicOps,
} from './stellar';

export interface ProvisionInput {
  hotPublicKey?: string;
  rescuePublicKey?: string;
  rescueSeed?: string;
  fastCap?: string | number;
  dailyCap?: string | number;
  delaySecs?: number;
  initialSpend?: string | number;
}

function httpError(statusCode: number, errorCode: string, message: string): Error {
  return Object.assign(new Error(message), { statusCode, errorCode });
}

function resolveHotKeypair(input: ProvisionInput): { kp: HotKeypair; raw: Uint8Array } {
  if (!input.hotPublicKey) {
    const kp = generateHotKeypair();
    return { kp, raw: hexToBytes(kp.rawPublicKeyHex) };
  }
  let raw: Uint8Array;
  let publicKey: string;
  if (/^G[A-Z2-7]{55}$/.test(input.hotPublicKey)) {
    publicKey = input.hotPublicKey;
    raw = new Uint8Array(Keypair.fromPublicKey(publicKey).rawPublicKey());
  } else {
    raw = hexToBytes(input.hotPublicKey);
    if (raw.length !== 32) {
      throw httpError(400, 'ValidationError', 'hotPublicKey must be 32 bytes');
    }
    publicKey = StrKey.encodeEd25519PublicKey(raw);
  }
  return {
    kp: {
      algorithm: 'ed25519',
      publicKey,
      secretKey: '',
      seedHex: '',
      rawPublicKeyHex: bytesToHex(raw),
    },
    raw,
  };
}

function resolveRescueKeypair(input: ProvisionInput): { kp: RescueKeypair; raw: Uint8Array } {
  if (input.rescueSeed) {
    const kp = rescueKeypairFromSeed(input.rescueSeed);
    if (
      input.rescuePublicKey &&
      kp.publicKey.toLowerCase() !== input.rescuePublicKey.toLowerCase()
    ) {
      throw httpError(
        400,
        'ValidationError',
        'rescuePublicKey does not match the key derived from rescueSeed',
      );
    }
    return { kp, raw: hexToBytes(kp.publicKey) };
  }
  if (input.rescuePublicKey) {
    const pub = input.rescuePublicKey.toLowerCase();
    const raw = hexToBytes(pub);
    if (raw.length !== 1952) {
      throw httpError(400, 'ValidationError', 'rescuePublicKey must be 1952 bytes');
    }
    return {
      kp: {
        algorithm: 'ml-dsa-65',
        publicKey: pub,
        secretKey: '',
        seed: '',
        fingerprint: computeRescueFingerprint(raw),
      },
      raw,
    };
  }
  const kp = generateRescueKeypair();
  return { kp, raw: hexToBytes(kp.publicKey) };
}

export async function provisionDemoSession(
  input: ProvisionInput = {},
  onStage?: (step: number, total: number, label: string) => void,
): Promise<DemoSession> {
  const testUsdc = getTestUsdcContractId();
  const wasmHash = getPullCordWasmHash();
  if (!testUsdc || !wasmHash) {
    throw httpError(503, 'NotDeployed', 'Testnet contracts are not deployed yet.');
  }
  if (!/^[0-9a-fA-F]{64}$/.test(wasmHash)) {
    throw httpError(503, 'NotDeployed', 'PullCord WASM hash is missing or invalid');
  }

  const fastCapRaw = parseTokenAmount(input.fastCap ?? '100', 7);
  const dailyCapRaw = parseTokenAmount(input.dailyCap ?? '250', 7);
  const initialSpendRaw = parseTokenAmount(input.initialSpend ?? '15', 7);
  const delaySecs = input.delaySecs ?? 60;
  if (fastCapRaw < BigInt(0)) {
    throw httpError(400, 'ValidationError', 'fastCap must be non-negative');
  }
  if (dailyCapRaw < fastCapRaw) {
    throw httpError(400, 'ValidationError', 'dailyCap must be >= fastCap');
  }
  if (!Number.isInteger(delaySecs) || delaySecs < 10) {
    throw httpError(400, 'ValidationError', 'delaySecs must be an integer >= 10');
  }
  if (initialSpendRaw < BigInt(0)) {
    throw httpError(400, 'ValidationError', 'initialSpend must be non-negative');
  }
  if (initialSpendRaw > fastCapRaw || initialSpendRaw > dailyCapRaw) {
    throw httpError(400, 'ValidationError', 'initialSpend exceeds the fast lane cap');
  }

  const { kp: hotKeypair, raw: hotRaw } = resolveHotKeypair(input);
  const { kp: rescueKeypair, raw: rescueRaw } = resolveRescueKeypair(input);
  if (initialSpendRaw > BigInt(0) && !hotKeypair.secretKey) {
    throw httpError(
      400,
      'ValidationError',
      'A caller-supplied hotPublicKey cannot sign the initial demo spend; pass initialSpend=0 or omit hotPublicKey.',
    );
  }

  // The last stage only runs when there is an initial spend to make.
  const totalStages = initialSpendRaw > BigInt(0) ? 8 : 7;
  const stage = (step: number, label: string) => onStage?.(step, totalStages, label);

  const sessionId = randomUUID();
  const oldAccount = Keypair.random();
  const thief = Keypair.random();
  const coffeeMerchant = Keypair.random().publicKey();

  stage(1, 'Creating the demo accounts');
  const createAccounts = await submitClassicOps([
    Operation.createAccount({
      destination: oldAccount.publicKey(),
      startingBalance: '20',
    }),
    Operation.createAccount({
      destination: thief.publicKey(),
      startingBalance: '2',
    }),
  ]);
  if (!createAccounts.ok) {
    throw httpError(
      502,
      createAccounts.errorCode ?? 'CreateAccountFailed',
      createAccounts.errorMessage ?? 'Failed to create demo accounts',
    );
  }

  stage(2, 'Deploying your PullCord vault');
  const deployVault = await createContractFromWasmHash({
    wasmHash,
    salt: randomBytes(32),
  });
  if (!deployVault.ok) {
    throw httpError(
      502,
      deployVault.errorCode ?? 'DeployFailed',
      deployVault.errorMessage ?? 'Failed to deploy PullCordVault',
    );
  }
  const vaultId = deployVault.contractId;

  stage(3, 'Deploying your Safe Haven');
  const deploySafeHaven = await createContractFromWasmHash({
    wasmHash,
    salt: randomBytes(32),
  });
  if (!deploySafeHaven.ok) {
    throw httpError(
      502,
      deploySafeHaven.errorCode ?? 'DeployFailed',
      deploySafeHaven.errorMessage ?? 'Failed to deploy Safe Haven',
    );
  }
  const safeHavenId = deploySafeHaven.contractId;

  stage(4, 'Setting the vault rules and keys');
  const initVault = await invokeContract({
    contractId: vaultId,
    fn: 'init',
    args: [
      nativeToScVal(hotRaw, { type: 'bytes' }),
      nativeToScVal(rescueRaw, { type: 'bytes' }),
      nativeToScVal(fastCapRaw, { type: 'i128' }),
      nativeToScVal(dailyCapRaw, { type: 'i128' }),
      nativeToScVal(BigInt(delaySecs), { type: 'u64' }),
      xdr.ScVal.scvVec([]),
    ],
  });
  if (!initVault.ok) {
    throw httpError(
      502,
      initVault.errorCode ?? 'InitFailed',
      initVault.errorMessage ?? 'Failed to initialize PullCordVault',
    );
  }

  stage(5, 'Setting up the Safe Haven');
  const safeHavenHot = new Uint8Array(Keypair.random().rawPublicKey());
  const initSafeHaven = await invokeContract({
    contractId: safeHavenId,
    fn: 'init',
    args: [
      nativeToScVal(safeHavenHot, { type: 'bytes' }),
      nativeToScVal(rescueRaw, { type: 'bytes' }),
      nativeToScVal(BigInt(0), { type: 'i128' }),
      nativeToScVal(BigInt(0), { type: 'i128' }),
      nativeToScVal(BigInt(10), { type: 'u64' }),
      xdr.ScVal.scvVec([]),
    ],
  });
  if (!initSafeHaven.ok) {
    throw httpError(
      502,
      initSafeHaven.errorCode ?? 'InitFailed',
      initSafeHaven.errorMessage ?? 'Failed to initialize Safe Haven',
    );
  }

  const fiveThousand = parseTokenAmount('5000', 7);
  stage(6, 'Funding the standard wallet with test tUSDC');
  const mintOld = await invokeContract({
    contractId: testUsdc,
    fn: 'mint',
    args: [
      new Address(oldAccount.publicKey()).toScVal(),
      nativeToScVal(fiveThousand, { type: 'i128' }),
    ],
  });
  if (!mintOld.ok) {
    throw httpError(
      502,
      mintOld.errorCode ?? 'MintFailed',
      mintOld.errorMessage ?? 'Failed to mint tUSDC to old account',
    );
  }
  stage(7, 'Funding the vault with test tUSDC');
  const mintVault = await invokeContract({
    contractId: testUsdc,
    fn: 'mint',
    args: [
      new Address(vaultId).toScVal(),
      nativeToScVal(fiveThousand, { type: 'i128' }),
    ],
  });
  if (!mintVault.ok) {
    throw httpError(
      502,
      mintVault.errorCode ?? 'MintFailed',
      mintVault.errorMessage ?? 'Failed to mint tUSDC to vault',
    );
  }

  let initialSpendProof: {
    amountRaw: string;
    txHash?: string;
    ledger?: number;
    explorerUrl?: string;
  } = { amountRaw: initialSpendRaw.toString() };
  if (initialSpendRaw > BigInt(0)) {
    const digestParams: DigestParams = {
      action: 'SPEND_FAST',
      networkPassphrase: NETWORK_PASSPHRASE,
      contractId: vaultId,
      token: testUsdc,
      to: coffeeMerchant,
      amount: initialSpendRaw.toString(),
      nonce: 0,
    };
    const sig = signHotAction(digestParams, hotKeypair);
    stage(8, 'Making a first $15 fast-lane payment');
    const coffee = await invokeContract({
      contractId: vaultId,
      fn: 'spend_fast',
      args: [
        new Address(testUsdc).toScVal(),
        new Address(coffeeMerchant).toScVal(),
        nativeToScVal(initialSpendRaw, { type: 'i128' }),
        nativeToScVal(BigInt(0), { type: 'u64' }),
        nativeToScVal(Buffer.from(sig), { type: 'bytes' }),
      ],
    });
    if (!coffee.ok) {
      throw httpError(
        502,
        coffee.errorCode ?? 'InitialSpendFailed',
        coffee.errorMessage ?? 'Initial fast-lane spend failed',
      );
    }
    initialSpendProof = {
      amountRaw: initialSpendRaw.toString(),
      txHash: coffee.txHash,
      ledger: coffee.ledger,
      explorerUrl: coffee.explorerUrl,
    };
  }

  if (!StrKey.isValidContract(vaultId) || !StrKey.isValidContract(safeHavenId)) {
    throw httpError(500, 'InternalError', 'Generated contract ID was invalid');
  }

  const txHashes: Record<string, string | undefined> = {
    createAccounts: createAccounts.txHash,
    deployPullCordVault: deployVault.txHash,
    deploySafeHavenVault: deploySafeHaven.txHash,
    initPullCordVault: initVault.txHash,
    initSafeHavenVault: initSafeHaven.txHash,
    mintOldAccount: mintOld.txHash,
    mintVault: mintVault.txHash,
    initialFastSpend: initialSpendProof.txHash,
  };
  const explorerUrls: Record<string, string | undefined> = {};
  for (const [k, hash] of Object.entries(txHashes)) {
    if (hash) explorerUrls[k] = explorerTxUrl(hash);
  }

  const sessionToken = signSessionToken({
    sessionId,
    vaultId,
    safeHavenId,
    tokenId: testUsdc,
    oldAccountPublicKey: oldAccount.publicKey(),
    thiefAddress: thief.publicKey(),
  });

  return {
    id: sessionId,
    sessionToken,
    demoOnly: true,
    network: 'testnet',
    networkPassphrase: NETWORK_PASSPHRASE,
    rpcUrl: RPC_URL,
    explorerBaseUrl: EXPLORER_BASE_URL,
    contractIds: {
      testUsdc,
      pullCordVault: vaultId,
      safeHavenVault: safeHavenId,
    },
    oldAccount: {
      publicKey: oldAccount.publicKey(),
      secretKey: oldAccount.secret(),
      initialTusdc: formatTokenAmount(fiveThousand, 7),
    },
    thiefAddress: thief.publicKey(),
    coffeeMerchant,
    hotKeypair,
    rescueKeypair,
    config: {
      fastCap: formatTokenAmount(fastCapRaw, 7),
      dailyCap: formatTokenAmount(dailyCapRaw, 7),
      delaySecs,
      fastCapRaw: fastCapRaw.toString(),
      dailyCapRaw: dailyCapRaw.toString(),
      initialSpendRaw: initialSpendRaw.toString(),
    },
    initialFastSpend: initialSpendProof,
    txHashes,
    explorerUrls,
    createdAt: new Date().toISOString(),
  };
}
