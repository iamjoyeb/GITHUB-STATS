import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'GitHub Stats SVG',
  description:
    'Self-hosted GitHub profile stats as dynamically generated SVG images — stats, top languages, streaks, activity graphs, trophies and contribution snakes.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
