'use client';

import { useCallback } from 'react';
import { useLanguage } from './language-context';
import { PORTAL_EN } from './portal-en';

// Portal metinleri: Türkçe metin anahtardır, sözlük portal-en.ts'te (mobil uygulama da kullanır)
export function usePortalText() {
  const { language, setLanguage } = useLanguage();
  const tp = useCallback((text: string) => (language === 'en' ? PORTAL_EN[text] ?? text : text), [language]);
  return { tp, language, setLanguage };
}

export { PORTAL_EN };
