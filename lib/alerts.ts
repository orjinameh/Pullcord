// Pure helpers for vault alerts: no network, no SDK, so they can be tested directly.

export const VAULT_EVENTS = [
  'fast_spend',
  'outflow_queued',
  'outflow_settled',
  'cord_pulled',
  'hot_key_rotated',
  'allowlist_updated',
] as const;

export interface ChainRow {
  contractId: string;
  txHash: string;
  ledger: number;
}

/** Reads one row from the Goldsky webhook. It is only a hint: the event itself is re-read from Stellar RPC. */
export function parseChainRow(raw: unknown): ChainRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const contractId = row.contract_id;
  const txHash = row.transaction_hash;
  const ledger = Number(row.ledger_sequence);
  if (typeof contractId !== 'string' || !/^C[A-Z2-7]{55}$/.test(contractId)) return null;
  if (typeof txHash !== 'string' || !/^[0-9a-f]{64}$/.test(txHash)) return null;
  if (!Number.isInteger(ledger) || ledger <= 0) return null;
  return { contractId, txHash, ledger };
}

export interface VaultEvent {
  /** Event name (first topic). */
  name: string;
  /** Remaining topics, already decoded to native values. */
  topics: unknown[];
  /** Data map, already decoded to native values. */
  data: Record<string, unknown>;
}

function short(value: unknown): string {
  const text = String(value ?? '');
  return text.length > 12 ? `${text.slice(0, 4)}…${text.slice(-4)}` : text;
}

/** Formats a 7-decimal token amount. */
export function formatUnits(value: unknown): string {
  const raw = BigInt(String(value ?? '0'));
  const scale = BigInt(10_000_000);
  const fraction = (raw % scale).toString().padStart(7, '0').replace(/0+$/, '');
  return `${raw / scale}${fraction ? `.${fraction}` : ''}`;
}

export interface AlertContext {
  vaultId: string;
  txHash: string;
  testUsdcContractId?: string;
  appUrl: string;
  explorerTxUrl: string;
}

export function formatAlert(event: VaultEvent, ctx: AlertContext): string | null {
  const { data, topics } = event;
  const amount = (value: unknown) =>
    data.token === ctx.testUsdcContractId
      ? `${formatUnits(value)} tUSDC`
      : `${formatUnits(value)} of token ${short(data.token)}`;

  let lines: string[];
  switch (event.name) {
    case 'outflow_queued': {
      const after = Number(data.execute_after);
      lines = [
        '🚨 A large transfer was queued from your vault',
        `${amount(data.amount)} to ${short(data.to)} (transfer #${String(topics[0])})`,
        Number.isFinite(after) && after > 0
          ? `It can leave after ${new Date(after * 1000).toISOString().slice(0, 19).replace('T', ' ')} UTC.`
          : 'It is waiting in the holding lane.',
        'Not you? Open PullCord and pull the cord with your rescue key.',
      ];
      break;
    }
    case 'fast_spend':
      lines = [
        '💸 Money left your vault through the fast lane',
        `${amount(data.amount)} to ${short(topics[0])}`,
        'Not you? Open PullCord and pull the cord to protect what is left.',
      ];
      break;
    case 'outflow_settled':
      lines = [
        '✅ A queued transfer was completed',
        `${amount(data.amount)} to ${short(data.to)} (transfer #${String(topics[0])})`,
      ];
      break;
    case 'cord_pulled':
      lines = [
        '🛑 The cord was pulled. Your vault is frozen',
        `${amount(data.swept_amount)} moved to ${short(topics[0])}`,
        data.cancelled_id == null ? '' : `Queued transfer #${String(data.cancelled_id)} was cancelled.`,
      ];
      break;
    case 'hot_key_rotated':
      lines = [
        '🔑 Your vault device key was replaced by the rescue key',
        data.unfreeze ? 'The vault is active again.' : '',
      ];
      break;
    case 'allowlist_updated':
      lines = [
        '📝 Your vault allowlist changed',
        `${short(topics[0])} was ${data.allowed ? 'added' : 'removed'}.`,
      ];
      break;
    default:
      return null;
  }

  return [
    ...lines.filter(Boolean),
    '',
    `Vault ${short(ctx.vaultId)} · Stellar Testnet`,
    `Proof: ${ctx.explorerTxUrl}`,
    ctx.appUrl,
  ]
    .join('\n')
    .trim();
}
