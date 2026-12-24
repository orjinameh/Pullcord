'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BellRing, ExternalLink } from 'lucide-react';

interface AlertsStatus {
  ok: boolean;
  available?: boolean;
  chats?: number;
  url?: string;
  message?: string;
}

async function callAlerts(sessionToken: string, action: 'status' | 'link'): Promise<AlertsStatus> {
  const res = await fetch('/api/alerts/link', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionToken, action }),
  });
  return (await res.json()) as AlertsStatus;
}

export function AlertsCard({ relayToken }: { relayToken: string }) {
  const [status, setStatus] = useState<AlertsStatus | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    callAlerts(relayToken, 'status')
      .then(setStatus)
      .catch(() => setStatus(null));
  }, [relayToken]);

  useEffect(() => {
    refresh();
    // Coming back from Telegram: show the new connection.
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  // Shown only when the server has alerts set up.
  if (!status?.available) return null;
  const chats = status.chats ?? 0;

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await callAlerts(relayToken, 'link');
      if (!result.url) throw new Error(result.message ?? 'Could not create a Telegram link.');
      setLink(result.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create a Telegram link.');
    } finally {
      setBusy(false);
    }
  };

  const buttonClass =
    'inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border-2 border-[#0E1B33] bg-white px-3 py-1.5 text-xs font-bold text-[#0E1B33] shadow-[0_2px_0_#0E1B33] disabled:opacity-50';

  return (
    <div className="space-y-2 rounded-2xl border-2 border-[#0E1B33] bg-white p-4 shadow-[0_5px_0_#0E1B33]">
      <div className="flex items-center gap-1.5">
        <BellRing className="h-4 w-4 shrink-0 text-[#0A7C6E]" aria-hidden="true" />
        <h3 className="font-display text-base font-bold text-[#0E1B33]">Telegram alerts</h3>
      </div>
      <p className="text-[11px] leading-snug text-[#0E1B33]/75">
        {chats > 0
          ? `Connected to ${chats} chat${chats === 1 ? '' : 's'}. Send /stop to the bot to turn alerts off.`
          : 'Get a message when money moves from this vault, so you know when to pull the cord.'}
      </p>
      {error && <p className="text-[11px] font-semibold text-[#C93829]">{error}</p>}
      {link ? (
        <a href={link} target="_blank" rel="noopener noreferrer" className={buttonClass} onClick={() => setLink(null)}>
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Open Telegram and tap Start
        </a>
      ) : (
        <button type="button" disabled={busy} onClick={() => void connect()} className={buttonClass}>
          {busy ? 'Working…' : chats > 0 ? 'Connect another chat' : 'Get Telegram alerts'}
        </button>
      )}
    </div>
  );
}
