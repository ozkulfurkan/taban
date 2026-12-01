'use client';

import { useEffect, useState } from 'react';
import DecimalInput from './decimal-input';

// Sayısal değer tutan alan için ondalık giriş: yazılan metin ayrı tutulur, böylece "12," ya da "0,0" yazarken
// virgül silinmez (değer hemen sayıya çevrilip geri yazıldığında "12," → "12" oluyordu). Dışarıdan değer
// değişirse (ör. KDV dahil fiyat hesaplanınca) metin güncellenir; kullanıcının yazdığı alan bozulmaz.
type Props = Omit<React.ComponentProps<typeof DecimalInput>, 'value' | 'onChange'> & {
  value: number; onValueChange: (n: number) => void; decimals?: number;
};

const show = (n: number, decimals: number) => (Number.isFinite(n) && n !== 0 ? String(Math.round(n * 10 ** decimals) / 10 ** decimals) : '');
const parse = (t: string) => { const n = parseFloat(t); return Number.isFinite(n) ? n : 0; };

export default function NumberInput({ value, onValueChange, decimals = 4, ...rest }: Props) {
  const [text, setText] = useState(() => show(value, decimals));
  useEffect(() => {
    // Yalnız değer gerçekten farklıysa (dışarıdan değiştiyse) metni yenile
    if (Math.abs(parse(text) - value) > 10 ** -(decimals + 1)) setText(show(value, decimals));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, decimals]);
  return (
    <DecimalInput
      {...rest}
      value={text}
      onChange={e => { setText(e.target.value); onValueChange(parse(e.target.value)); }}
    />
  );
}
