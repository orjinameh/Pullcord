import { ImageResponse } from 'next/og';

export const alt = 'PullCord — Undo button for stolen wallets.';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

const BOLT_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];
const TICK_ANGLES = Array.from({ length: 12 }, (_, i) => i * 30);

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#EEF3F8',
          padding: '72px 88px',
          color: '#0E1B33',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            maxWidth: '640px',
            gap: '22px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <svg viewBox="0 0 40 40" width="54" height="54">
              <defs>
                <linearGradient id="og-s" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#32CEBA" />
                  <stop offset="100%" stopColor="#0C9684" />
                </linearGradient>
                <linearGradient id="og-c" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FF8575" />
                  <stop offset="100%" stopColor="#E04331" />
                </linearGradient>
              </defs>
              <path
                d="M 20 3 C 26 3 31 4.5 35 6.8 V 19.5 C 35 28.5 28 34.2 20 37.5 C 12 34.2 5 28.5 5 19.5 V 6.8 C 9 4.5 14 3 20 3 Z"
                fill="url(#og-s)"
                stroke="#0A6E61"
                strokeWidth="1.2"
              />
              <rect x="14.5" y="7.5" width="11" height="2.8" rx="1.4" fill="#FFFFFF" />
              <line x1="20" y1="10" x2="20" y2="20.5" stroke="url(#og-c)" strokeWidth="3.2" strokeLinecap="round" />
              <rect x="17.8" y="19.5" width="4.4" height="3" rx="1.2" fill="#EEF3F8" />
              <path
                d="M 20 22 C 22 22 24 25.5 24 27.8 C 24 30.2 22.2 31.8 20 31.8 C 17.8 31.8 16 30.2 16 27.8 C 16 25.5 18 22 20 22 Z"
                fill="url(#og-c)"
                stroke="#FFFFFF"
                strokeWidth="1"
              />
            </svg>
            <span
              style={{
                fontSize: '42px',
                fontWeight: 800,
                letterSpacing: '-0.03em',
                color: '#0E1B33',
              }}
            >
              PullCord
            </span>
          </div>

          <div
            style={{
              fontSize: '64px',
              fontWeight: 800,
              lineHeight: 1.06,
              letterSpacing: '-0.03em',
              color: '#0E1B33',
            }}
          >
            Undo button for stolen wallets.
          </div>

          <div
            style={{
              fontSize: '26px',
              lineHeight: 1.38,
              color: '#3B4B7A',
            }}
          >
            Bounded daily spends, a holding lane for big transfers, and a post-quantum ML-DSA-65 emergency cord on Stellar Testnet.
          </div>
        </div>

        {/* Front-view round-door Vault illustration */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '360px',
            height: '390px',
          }}
        >
          <svg viewBox="0 0 240 260" width="330" height="358">
            <defs>
              <linearGradient id="v-body" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#586CA3" />
                <stop offset="55%" stopColor="#3B4B7A" />
                <stop offset="100%" stopColor="#2A375C" />
              </linearGradient>
              <linearGradient id="v-rim" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#8395C4" />
                <stop offset="50%" stopColor="#6376AA" />
                <stop offset="100%" stopColor="#465787" />
              </linearGradient>
              <linearGradient id="v-face" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#364673" />
                <stop offset="100%" stopColor="#222F52" />
              </linearGradient>
              <linearGradient id="v-dial" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E6ECF5" />
                <stop offset="100%" stopColor="#B8C5D8" />
              </linearGradient>
            </defs>

            <rect x="48" y="224" width="36" height="14" rx="5" fill="#232E4D" stroke="#18213A" strokeWidth="1.5" />
            <rect x="156" y="224" width="36" height="14" rx="5" fill="#232E4D" stroke="#18213A" strokeWidth="1.5" />
            <rect x="24" y="24" width="192" height="200" rx="26" fill="url(#v-body)" stroke="#222E4E" strokeWidth="1.5" />
            <rect x="38" y="30" width="164" height="10" rx="5" fill="#FFFFFF" opacity="0.14" />
            <rect x="16" y="64" width="14" height="26" rx="5" fill="#7D8FB8" stroke="#222E4E" strokeWidth="1.5" />
            <rect x="16" y="156" width="14" height="26" rx="5" fill="#7D8FB8" stroke="#222E4E" strokeWidth="1.5" />
            <circle cx="120" cy="124" r="78" fill="#1D2745" opacity="0.45" />
            <circle cx="120" cy="124" r="74" fill="url(#v-rim)" stroke="#222E4E" strokeWidth="1.5" />

            {BOLT_ANGLES.map((deg) => {
              const rad = (deg * Math.PI) / 180;
              return (
                <circle
                  key={deg}
                  cx={(120 + 68 * Math.cos(rad)).toFixed(2)}
                  cy={(124 + 68 * Math.sin(rad)).toFixed(2)}
                  r="3.5"
                  fill="#DCE5F2"
                  stroke="#2E3D66"
                  strokeWidth="1"
                />
              );
            })}

            <circle cx="120" cy="124" r="62" fill="url(#v-face)" stroke="#1C2642" strokeWidth="1.5" />
            <circle cx="120" cy="124" r="26" fill="url(#v-dial)" stroke="#222E4E" strokeWidth="1.5" />

            {TICK_ANGLES.map((deg) => {
              const rad = (deg * Math.PI) / 180;
              return (
                <line
                  key={deg}
                  x1={(120 + 18.5 * Math.cos(rad)).toFixed(2)}
                  y1={(124 + 18.5 * Math.sin(rad)).toFixed(2)}
                  x2={(120 + 23.2 * Math.cos(rad)).toFixed(2)}
                  y2={(124 + 23.2 * Math.sin(rad)).toFixed(2)}
                  stroke="#3B4B7A"
                  strokeWidth={deg % 90 === 0 ? 2 : 1.2}
                  strokeLinecap="round"
                />
              );
            })}

            <circle cx="120" cy="124" r="10" fill="#3B4B7A" stroke="#1E2846" strokeWidth="1.5" />
            <line x1="120" y1="124" x2="120" y2="115" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="192" cy="48" r="10" fill="rgba(16,181,160,0.42)" />
            <circle cx="192" cy="48" r="7.5" fill="#1E2947" />
            <circle cx="192" cy="48" r="6" fill="#10B5A0" stroke="#1B2540" strokeWidth="1" />
            <circle cx="190" cy="46" r="1.8" fill="#FFFFFF" opacity="0.7" />
          </svg>
        </div>
      </div>
    ),
    { ...size },
  );
}
