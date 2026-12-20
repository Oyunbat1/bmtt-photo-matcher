import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'БМТТ · Зураг тааруулагч', robots: 'noindex' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="mn">
      <body>{children}</body>
    </html>
  );
}
