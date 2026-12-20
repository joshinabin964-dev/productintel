import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

// 🔥 MOBILE POLISH: Viewport settings to prevent zoom and set theme color
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1, // Prevents annoying zoom on mobile inputs
  themeColor: '#4f46e5', // Indigo status bar on Android
};

export const metadata: Metadata = {
  title: 'ProductIntel — Stop guessing. Start understanding.',
  description: 'Discover what your customers actually want. AI-powered product intelligence platform.',
  manifest: '/manifest.json', // Links to the PWA manifest we created
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'ProductIntel',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans antialiased bg-white text-slate-900">{children}</body>
    </html>
  );
}