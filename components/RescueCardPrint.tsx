'use client';

import React, { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Shield } from 'lucide-react';
import { MLDSA_CONTEXT } from '@/lib/pullcord/crypto';

interface RescueCardPrintProps {
  vaultContractId: string;
  rescueFingerprint: string;
  isDemoKey: boolean;
}

const emptySubscribe = () => () => {};

export function RescueCardPrint({
  vaultContractId,
  rescueFingerprint,
  isDemoKey,
}: RescueCardPrintProps) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const printedDate = useSyncExternalStore(
    emptySubscribe,
    () => new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
    () => '',
  );

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div id="print-root" aria-hidden="true">
      <div className="print-rescue-card">
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div>
            <div
              style={{
                fontSize: '20px',
                fontWeight: 800,
                color: '#0E1B33',
                lineHeight: 1.15,
              }}
            >
              PullCord Rescue Card
            </div>
            <div
              style={{
                marginTop: '4px',
                fontSize: '11px',
                fontWeight: 700,
                color: '#0A7C6E',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              }}
            >
              ML-DSA-65 · FIPS 204 · CAP-0087
            </div>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              border: '2px solid #0E1B33',
              backgroundColor: '#10B5A0',
              color: '#FFFFFF',
              flexShrink: 0,
            }}
          >
            <Shield style={{ width: '18px', height: '18px' }} />
          </div>
        </div>

        <div
          style={{
            marginTop: '16px',
            borderRadius: '10px',
            border: '1px solid rgba(14,27,51,0.2)',
            backgroundColor: '#EEF3F8',
            padding: '10px 12px',
          }}
        >
          <div
            style={{
              fontSize: '9px',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              color: 'rgba(14,27,51,0.6)',
            }}
          >
            SHA-256 Rescue Fingerprint
          </div>
          <div
            style={{
              marginTop: '4px',
              fontSize: '11px',
              fontWeight: 600,
              color: '#0E1B33',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              overflowWrap: 'anywhere',
              wordBreak: 'break-word',
              lineHeight: 1.45,
            }}
          >
            {rescueFingerprint}
          </div>
        </div>

        <div
          style={{
            marginTop: '12px',
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '8px',
          }}
        >
          <div
            style={{
              borderRadius: '8px',
              backgroundColor: '#EEF3F8',
              padding: '8px 10px',
            }}
          >
            <div style={{ fontSize: '9px', textTransform: 'uppercase', color: 'rgba(14,27,51,0.55)' }}>
              Key / Sig Size
            </div>
            <div
              style={{
                marginTop: '2px',
                fontSize: '11px',
                fontWeight: 600,
                color: '#0E1B33',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              }}
            >
              1,952 B / 3,309 B
            </div>
          </div>

          <div
            style={{
              borderRadius: '8px',
              backgroundColor: '#EEF3F8',
              padding: '8px 10px',
            }}
          >
            <div style={{ fontSize: '9px', textTransform: 'uppercase', color: 'rgba(14,27,51,0.55)' }}>
              Context
            </div>
            <div
              style={{
                marginTop: '2px',
                fontSize: '11px',
                fontWeight: 600,
                color: '#0E1B33',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
              }}
            >
              {MLDSA_CONTEXT}
            </div>
          </div>

          <div
            style={{
              gridColumn: '1 / -1',
              borderRadius: '8px',
              backgroundColor: '#EEF3F8',
              padding: '8px 10px',
            }}
          >
            <div style={{ fontSize: '9px', textTransform: 'uppercase', color: 'rgba(14,27,51,0.55)' }}>
              Vault Contract ID (Full)
            </div>
            <div
              style={{
                marginTop: '2px',
                fontSize: '11px',
                fontWeight: 600,
                color: '#0E1B33',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                overflowWrap: 'anywhere',
                wordBreak: 'break-word',
                lineHeight: 1.45,
              }}
            >
              {vaultContractId}
            </div>
          </div>
        </div>

        <div
          style={{
            marginTop: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '10px',
            color: 'rgba(14,27,51,0.65)',
          }}
        >
          <span>Network: Stellar Testnet</span>
          <span>Date: {printedDate}</span>
        </div>

        <p
          style={{
            marginTop: '12px',
            paddingTop: '10px',
            borderTop: '1px solid rgba(14,27,51,0.15)',
            fontSize: '10px',
            lineHeight: 1.45,
            color: '#0E1B33',
          }}
        >
          Keep this card offline. The rescue key file is separate and is what actually pulls the cord.
          {isDemoKey ? ' Demo keys are throwaway Testnet keys with no real value.' : ''}
        </p>
      </div>
    </div>,
    document.body,
  );
}
