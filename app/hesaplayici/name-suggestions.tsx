'use client';

import { useEffect, useState } from 'react';

// Malzeme adı önerileri: firmanın daha önce kaydettiği hesaplamalardaki adlar (sabit liste yok; G-19)
export function useMaterialNames() {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    fetch('/api/hesaplayici').then(r => r.json()).then((list: any) => {
      if (!Array.isArray(list)) return;
      const set = new Set<string>();
      for (const c of list) for (const i of c?.items ?? []) { const n = String(i?.name ?? '').trim(); if (n) set.add(n); }
      setNames(Array.from(set).sort((a, b) => a.localeCompare(b, 'tr')));
    }).catch(() => {});
  }, []);
  return names;
}

export const MATERIAL_NAMES_ID = 'hesaplayici-malzeme-adlari';

export function MaterialNamesList({ names }: { names: string[] }) {
  return <datalist id={MATERIAL_NAMES_ID}>{names.map(n => <option key={n} value={n} />)}</datalist>;
}
