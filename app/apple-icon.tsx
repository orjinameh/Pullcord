import { ImageResponse } from 'next/og';

export const size = {
  width: 180,
  height: 180,
};
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#EEF3F8',
        }}
      >
        <svg viewBox="0 0 40 40" width="132" height="132">
          <defs>
            <linearGradient id="s" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#32CEBA" />
              <stop offset="100%" stopColor="#0C9684" />
            </linearGradient>
            <linearGradient id="c" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FF8575" />
              <stop offset="100%" stopColor="#E04331" />
            </linearGradient>
          </defs>
          <path
            d="M 20 3 C 26 3 31 4.5 35 6.8 V 19.5 C 35 28.5 28 34.2 20 37.5 C 12 34.2 5 28.5 5 19.5 V 6.8 C 9 4.5 14 3 20 3 Z"
            fill="url(#s)"
            stroke="#0A6E61"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect x="14.5" y="7.5" width="11" height="2.8" rx="1.4" fill="#FFFFFF" opacity="0.92" />
          <line x1="20" y1="10" x2="20" y2="20.5" stroke="url(#c)" strokeWidth="3.2" strokeLinecap="round" />
          <rect x="17.8" y="19.5" width="4.4" height="3" rx="1.2" fill="#EEF3F8" />
          <path
            d="M 20 22 C 22 22 24 25.5 24 27.8 C 24 30.2 22.2 31.8 20 31.8 C 17.8 31.8 16 30.2 16 27.8 C 16 25.5 18 22 20 22 Z"
            fill="url(#c)"
            stroke="#FFFFFF"
            strokeWidth="1"
          />
        </svg>
      </div>
    ),
    { ...size },
  );
}
