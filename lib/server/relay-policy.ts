/**
 * Relay policy: which relayed calls are "rescue" calls.
 *
 * Rescue calls (pull_cord, rotate_hot_key) must keep working when the shared
 * sponsor budget is spent or the sponsor balance dips below the soft floor,
 * because those are exactly the moments an owner needs the cord. They get their
 * own, separate limits instead of the shared daily budget.
 *
 * Exempting them from the shared gates does not let anyone skip verification:
 * the session token is still checked, the contract and method are still
 * allow-listed, and the transaction is still simulated before it is submitted,
 * so a request without a valid rescue signature fails without costing fees.
 */
export const RESCUE_FUNCTIONS: ReadonlySet<string> = new Set(['pull_cord', 'rotate_hot_key']);

export const RESCUE_LIMITS = {
  /** Per client network, per minute. */
  ipPerMinute: 30,
  /** Per vault, per hour. */
  vaultPerHour: 30,
  /** Across all vaults, per 24 hours. */
  globalPerDay: 500,
} as const;

export function isRescueCall(req: unknown): boolean {
  if (!req || typeof req !== 'object') return false;
  const fn = (req as { fn?: unknown }).fn;
  return typeof fn === 'string' && RESCUE_FUNCTIONS.has(fn);
}
