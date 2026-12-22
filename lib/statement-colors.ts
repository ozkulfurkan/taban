// Ekstre hareket türlerinin renkleri (web ve mobil aynı eşlemeyi kullanır).
// Satırın tamamı açık bir arka planla, solda da koyu bir şeritle boyanır; rozet aynı tonda olur.

export type HareketGroup = 'satis' | 'alis' | 'tahsilat' | 'odeme' | 'iade' | 'fis' | 'duzeltme' | 'diger';

export type HareketTone = {
  group: HareketGroup;
  label: string;
  /** Tailwind: satır arka planı */
  row: string;
  /** Tailwind: kalem alt satırı (daha açık) */
  sub: string;
  /** Tailwind: rozet */
  badge: string;
  /** Tailwind: sol şerit rengi (border-l-4 ile) */
  bar: string;
  /** Mobil için hex: arka plan, şerit, rozet metni */
  hex: { bg: string; bar: string; text: string };
};

const TONES: Record<HareketGroup, HareketTone> = {
  satis: {
    group: 'satis', label: 'Satış', row: 'bg-sky-50', sub: 'bg-sky-50/50', badge: 'bg-sky-100 text-sky-800', bar: 'border-l-sky-400',
    hex: { bg: '#f0f9ff', bar: '#38bdf8', text: '#075985' },
  },
  alis: {
    group: 'alis', label: 'Alış', row: 'bg-violet-50', sub: 'bg-violet-50/50', badge: 'bg-violet-100 text-violet-800', bar: 'border-l-violet-400',
    hex: { bg: '#f5f3ff', bar: '#a78bfa', text: '#5b21b6' },
  },
  tahsilat: {
    group: 'tahsilat', label: 'Tahsilat / Çek', row: 'bg-emerald-50', sub: 'bg-emerald-50/50', badge: 'bg-emerald-100 text-emerald-800', bar: 'border-l-emerald-400',
    hex: { bg: '#ecfdf5', bar: '#34d399', text: '#065f46' },
  },
  odeme: {
    group: 'odeme', label: 'Ödeme', row: 'bg-orange-50', sub: 'bg-orange-50/50', badge: 'bg-orange-100 text-orange-800', bar: 'border-l-orange-400',
    hex: { bg: '#fff7ed', bar: '#fb923c', text: '#9a3412' },
  },
  iade: {
    group: 'iade', label: 'İade', row: 'bg-red-50', sub: 'bg-red-50/50', badge: 'bg-red-100 text-red-700', bar: 'border-l-red-400',
    hex: { bg: '#fef2f2', bar: '#f87171', text: '#b91c1c' },
  },
  fis: {
    group: 'fis', label: 'Borç / Alacak Fişi', row: 'bg-amber-50', sub: 'bg-amber-50/50', badge: 'bg-amber-100 text-amber-800', bar: 'border-l-amber-400',
    hex: { bg: '#fffbeb', bar: '#fbbf24', text: '#92400e' },
  },
  duzeltme: {
    group: 'duzeltme', label: 'Bakiye Düzeltme', row: 'bg-ink-50', sub: 'bg-ink-50/50', badge: 'bg-ink-100 text-ink-600', bar: 'border-l-ink-300',
    hex: { bg: '#f8fafc', bar: '#cbd5e1', text: '#475569' },
  },
  diger: {
    group: 'diger', label: 'Diğer', row: 'bg-white', sub: 'bg-white', badge: 'bg-ink-100 text-ink-600', bar: 'border-l-transparent',
    hex: { bg: '#ffffff', bar: 'transparent', text: '#475569' },
  },
};

const GROUP_OF: Record<string, HareketGroup> = {
  'Satış': 'satis',
  'Alış': 'alis',
  'Tahsilat': 'tahsilat',
  'Çek': 'tahsilat',
  'Ödeme': 'odeme',
  'İade': 'iade',
  'Alış İadesi': 'iade',
  'Borç Fişi': 'fis',
  'Alacak Fişi': 'fis',
  'Bakiye Düzeltme': 'duzeltme',
};

export function hareketGroup(hareket: string | null | undefined): HareketGroup {
  return GROUP_OF[(hareket || '').trim()] ?? 'diger';
}

export function hareketTone(hareket: string | null | undefined): HareketTone {
  return TONES[hareketGroup(hareket)];
}

/**
 * Satır listesi için tonlar: kalem alt satırları (hareket boş) bağlı oldukları faturanın tonunu alır.
 * Dönüş: satır id → ton.
 */
export function rowTones<R extends { id: string; hareket: string; isSubRow?: boolean; parentId?: string }>(rows: R[]): Map<string, HareketTone> {
  const out = new Map<string, HareketTone>();
  let lastMain: HareketTone = TONES.diger;
  for (const r of rows) {
    if (r.isSubRow) {
      out.set(r.id, (r.parentId && out.get(r.parentId)) || lastMain);
    } else {
      lastMain = hareketTone(r.hareket);
      out.set(r.id, lastMain);
    }
  }
  return out;
}

/** Lejant: listede geçen gruplar, sabit sırayla */
export function legendTones(rows: { hareket: string; isSubRow?: boolean }[]): HareketTone[] {
  const seen = new Set<HareketGroup>();
  for (const r of rows) if (!r.isSubRow) seen.add(hareketGroup(r.hareket));
  const order: HareketGroup[] = ['satis', 'alis', 'tahsilat', 'odeme', 'iade', 'fis', 'duzeltme'];
  return order.filter(g => seen.has(g)).map(g => TONES[g]);
}
