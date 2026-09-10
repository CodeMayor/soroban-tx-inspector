import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Soroban Tx Inspector',
  description: 'Paste a transaction, see what it actually costs and does \u2014 before you sign anything.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
