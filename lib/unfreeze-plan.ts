/**
 * Decides what must be cancelled before a frozen vault is safe to unfreeze.
 *
 * `settle_queued` is permissionless, so any queued transfer that is neither
 * cancelled nor settled could leave the vault once it is unfrozen. Unfreezing is
 * only allowed when every queued id (1 .. nextPendingId - 1) has been read.
 */
export interface PlanPending {
  id: number;
  cancelled: boolean;
  settled: boolean;
}

export type UnfreezePlan =
  | { ok: true; cancelIds: number[] }
  | { ok: false; reason: string };

export function planUnfreeze(nextPendingId: number, pending: readonly PlanPending[]): UnfreezePlan {
  if (!Number.isInteger(nextPendingId) || nextPendingId < 1) {
    return { ok: false, reason: 'Could not read the holding lane. Refresh and try again.' };
  }
  const byId = new Map(pending.map((p) => [p.id, p]));
  const cancelIds: number[] = [];
  for (let id = 1; id < nextPendingId; id++) {
    const entry = byId.get(id);
    if (!entry) {
      return {
        ok: false,
        reason: `Queued transfer #${id} could not be read, so unfreezing is not safe yet. Refresh and try again.`,
      };
    }
    if (!entry.cancelled && !entry.settled) cancelIds.push(id);
  }
  return { ok: true, cancelIds };
}
