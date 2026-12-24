// Proving control of a vault's rescue key, so the vault can be opened on a new device.

/** Its own signing context, so a recovery proof can never be replayed as a contract action. */
export const RECOVER_CONTEXT = 'pullcord:recover:v1';
export const RECOVER_MAX_AGE_MS = 5 * 60 * 1000;

export function recoveryMessage(vaultId: string, ownerAddress: string, issuedAt: number): Uint8Array {
  return new TextEncoder().encode(`pullcord-recover|testnet|${vaultId}|${ownerAddress}|${issuedAt}`);
}

export function isFreshProof(issuedAt: number, now: number): boolean {
  return Number.isInteger(issuedAt) && Math.abs(now - issuedAt) <= RECOVER_MAX_AGE_MS;
}
