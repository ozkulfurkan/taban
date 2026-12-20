import type { Metadata } from 'next';

// Link ile paylaşılan makbuz: arama motorlarına kapalı, link önizlemelerinde cari adı görünmez
export const metadata: Metadata = {
  title: 'Makbuz',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
