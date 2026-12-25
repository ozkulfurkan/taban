import type { Metadata } from 'next';
import { Fraunces } from 'next/font/google';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import './globals.css';
import { Providers } from './providers';

export const dynamic = "force-dynamic";

// Metin ve tablolar: Geist · Başlıklar: Fraunces (serif) · Tutarlar/kodlar: Geist Mono
const fraunces = Fraunces({ subsets: ['latin', 'latin-ext'], variable: '--font-fraunces', display: 'swap', axes: ['opsz', 'SOFT'] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXTAUTH_URL || 'http://localhost:3000'),
  title: 'SoleCost - Cari, Stok, Sipariş, Fatura ve Maliyet Takibi',
  description: 'Alım-satım, hizmet ve üretim firmaları için ön muhasebe: cari, stok, sipariş, e-Fatura ve maliyet. Ayakkabı ve taban üreticilerine özel akışlar.',
  icons: {
    // Safari'nin eski sürümleri SVG sekme simgesini göstermez: .ico önce, SVG destekleyen tarayıcı için ardından
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/favicon.svg', type: 'image/svg+xml', sizes: 'any' },
    ],
    apple: '/apple-touch-icon.png',
  },
  openGraph: {
    images: ['/og-image.png'],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="tr" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable} ${fraunces.variable}`}>
      <body className="font-sans antialiased" suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
