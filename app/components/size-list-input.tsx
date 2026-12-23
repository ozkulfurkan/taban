'use client';

// Ürünün beden / numara listesi: yeni ürün ve ürün detayı aynı kutuyu kullanır.
import { useState } from 'react';
import { X } from '@/app/components/icons';

export function parseSizeInput(input: string): string[] {
  const result: string[] = [];
  for (const part of input.split(',').map(v => v.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)-(\d+)$/);
    if (m) {
      const [from, to] = [parseInt(m[1]), parseInt(m[2])];
      const step = from <= to ? 1 : -1;
      for (let i = from; step > 0 ? i <= to : i >= to; i += step) result.push(String(i));
    } else {
      result.push(part);
    }
  }
  return result;
}

export default function SizeListInput({ value, onChange, general }: {
  value: string[]; onChange: (v: string[]) => void;
  /** Taban üreticisi ve hammaddeci dışındaki tipler "beden" der */
  general: boolean;
}) {
  const [text, setText] = useState('');
  const add = () => {
    onChange(Array.from(new Set([...value, ...parseSizeInput(text)])));
    setText('');
  };
  return (
    <div className="space-y-2" data-testid="size-list">
      <div className="flex gap-2">
        <input value={text} onChange={e => setText(e.target.value)} aria-label={general ? 'Beden ekle' : 'Boy ekle'} data-testid="size-list-input"
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} onBlur={() => { if (text.trim()) add(); }}
          placeholder="36-40 veya 36,37,38 veya S,M,L"
          className="flex-1 min-w-0 px-2 py-1.5 border border-ink-200 rounded text-sm outline-none focus:ring-1 focus:ring-brand-500" />
        <button type="button" onClick={add} className="px-3 py-1 bg-brand-700 hover:bg-brand-800 text-white rounded text-xs font-medium">Ekle</button>
      </div>
      <p className="text-xs text-ink-400">
        {general ? 'Aralık yazarsanız aradaki bedenler listelenir:' : 'Asorti aralığı girerseniz o numaralar listelenir:'} <span className="font-medium text-ink-500">36-40</span>
        {' '}· Virgülle toplu ekleyebilirsiniz: <span className="font-medium text-ink-500">36,37,38</span>
      </p>
      <div className="flex flex-wrap gap-1.5">
        {value.map(s => (
          <span key={s} className="flex items-center gap-1 px-2 py-0.5 bg-brand-100 text-brand-800 rounded-full text-xs font-semibold">
            {s}
            <button type="button" aria-label={`${s} çıkar`} onClick={() => onChange(value.filter(x => x !== s))} className="hover:text-red-600"><X className="w-3 h-3" /></button>
          </span>
        ))}
        {value.length === 0 && <span className="text-xs text-ink-400 italic">{general ? 'Beden eklemezseniz siparişte hazır liste gelir' : 'Henüz boy eklenmedi'}</span>}
      </div>
    </div>
  );
}
