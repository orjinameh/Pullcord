import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-display',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-body',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'PullCord — Undo Button for Stolen Stellar Wallets',
  description:
    'The freeze card and undo button for stolen Stellar wallets. Small spends pass instantly, large transfers wait in a holding lane, and a post-quantum ML-DSA-65 emergency cord sweeps funds to a Safe Haven.',
  openGraph: {
    title: 'PullCord — Undo Button for Stolen Stellar Wallets',
    description:
      'Small spends pass instantly. Large transfers wait in a holding lane. Pull an ML-DSA-65 emergency cord to cancel, revoke, and sweep funds to a Safe Haven.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'PullCord — Undo Button for Stolen Stellar Wallets',
    description:
      'The freeze card and undo button for stolen Stellar wallets with native ML-DSA-65 rescue auth on Soroban.',
  },
};

export const viewport: Viewport = {
  themeColor: '#EEF3F8',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${bricolage.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="font-sans text-[#0E1B33] bg-[#EEF3F8] antialiased selection:bg-[#FF5A47]/20 selection:text-[#0E1B33]"
      >
        {children}
      </body>
    </html>
  );
}
