'use client';

// Satış formunda e-Fatura türü (G-33): senaryo (temel / ticari), tip (satış / istisna / ihraç kayıtlı / tevkifat),
// istisna ya da tevkifat kodu ve faturaya yazılacak yasal açıklama metni. Tutarlar sunucuda yeniden hesaplanır.
import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_TAX, EINVOICE_TYPES, SCENARIO_LABELS, TYPE_LABELS, WITHHOLDING_CODES,
  exemptionCodesFor, forcesZeroVat, vatNotCollected, legalNote, type EInvoiceTax, type EInvoiceType,
} from '@/lib/einvoice/codes';

export type TaxAdjust = { zeroVat: boolean; withholdingRate: number | null; vatNotCollected?: boolean };

/** Türün durumu; `initial` düzenlemede mevcut fatura */
export function useEInvoiceTax(initial?: Partial<EInvoiceTax> | null) {
  const [tax, setTax] = useState<EInvoiceTax>(() => ({ ...DEFAULT_TAX, ...pickTax(initial) }));
  const [firmNotes, setFirmNotes] = useState<Record<string, string>>({});
  useEffect(() => {
    fetch('/api/einvoice/status').then(r => (r.ok ? r.json() : null)).then(d => {
      if (d?.exemptionNotes && typeof d.exemptionNotes === 'object') setFirmNotes(d.exemptionNotes);
    }).catch(() => {});
  }, []);
  const adjust: TaxAdjust = {
    zeroVat: forcesZeroVat(tax.einvoiceType),
    vatNotCollected: vatNotCollected(tax.einvoiceType),
    withholdingRate: tax.einvoiceType === 'TEVKIFAT' ? tax.withholdingRate : null,
  };
  return { tax, setTax, firmNotes, adjust, payload: () => ({ ...tax }) };
}

function pickTax(v?: Partial<EInvoiceTax> | null): Partial<EInvoiceTax> {
  if (!v) return {};
  const { einvoiceScenario, einvoiceType, exemptionCode, withholdingCode, withholdingRate, exemptionNote } = v;
  return Object.fromEntries(Object.entries({ einvoiceScenario, einvoiceType, exemptionCode, withholdingCode, withholdingRate, exemptionNote })
    .filter(([, x]) => x !== undefined)) as Partial<EInvoiceTax>;
}

export default function EInvoiceTypeFields({ tax, setTax, firmNotes, types = EINVOICE_TYPES, showScenario = true, extra }: {
  tax: EInvoiceTax; setTax: (f: (t: EInvoiceTax) => EInvoiceTax) => void; firmNotes: Record<string, string>;
  /** Seçilebilen tipler (e-Arşiv'de ihraç kayıtlı yok) */
  types?: readonly EInvoiceType[];
  /** Senaryo seçimi (e-Fatura penceresinde gönder düğmesinde seçilir) */
  showScenario?: boolean;
  /** Tip seçiminin yanındaki alan (pencerede KDV oranı) */
  extra?: React.ReactNode;
}) {
  const input = 'mt-1 w-full px-3 py-2 border border-ink-200 rounded-lg text-sm bg-white';
  const type = tax.einvoiceType;
  const codes = exemptionCodesFor(type);
  const wCode = WITHHOLDING_CODES.find(c => c.code === tax.withholdingCode);
  // Kodun varsayılan metni (firma metni ya da kanuni metin); kullanıcı değiştirirse exemptionNote'a yazılır
  const defaultNote = useMemo(() => legalNote({ ...tax, exemptionNote: null }, firmNotes), [tax, firmNotes]);
  const shownNote = tax.exemptionNote ?? defaultNote ?? '';

  const setType = (t: EInvoiceType) => setTax(x => ({
    ...x, einvoiceType: t, exemptionCode: null, withholdingCode: null, withholdingRate: null, exemptionNote: null,
  }));

  return (
    <div className="space-y-2 border-t border-brand-200 pt-2" data-testid="einvoice-type">
      <div className="grid grid-cols-2 gap-2">
        {showScenario && <label className="text-xs text-ink-500">Senaryo
          <select value={tax.einvoiceScenario} onChange={e => setTax(x => ({ ...x, einvoiceScenario: e.target.value as any }))} className={input} data-testid="einvoice-scenario">
            {(['TEMEL', 'TICARI'] as const).map(s => <option key={s} value={s}>{SCENARIO_LABELS[s]}</option>)}
          </select>
        </label>}
        <label className="text-xs text-ink-500">Fatura tipi
          <select value={type} onChange={e => setType(e.target.value as EInvoiceType)} className={input} data-testid="einvoice-type-select">
            {types.map(t => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
          </select>
        </label>
        {extra}
      </div>
      {showScenario && tax.einvoiceScenario === 'TICARI' && (
        <p className="text-xs text-ink-500">Ticari faturayı alıcı 8 gün içinde kabul ya da reddedebilir. Yalnız e-Fatura mükellefi müşteriye kesilir.</p>
      )}

      {codes.length > 0 && (
        <label className="block text-xs text-ink-500">{type === 'IHRACKAYITLI' ? 'İhraç kayıtlı satış kodu' : 'İstisna kodu'}
          <select value={tax.exemptionCode ?? ''} onChange={e => setTax(x => ({ ...x, exemptionCode: e.target.value || null, exemptionNote: null }))} className={input} data-testid="einvoice-exemption-code">
            <option value="">Seçin</option>
            {codes.map(c => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
          </select>
        </label>
      )}
      {type === 'ISTISNA' && <p className="text-xs text-ink-500">Bu tipte KDV %0 uygulanır.</p>}
      {type === 'SATIS' && showScenario && (
        <p className="text-[11px] text-ink-400" data-testid="einvoice-zero-vat-hint">KDV %0 seçerseniz: işlem istisnaysa İstisna tipini seçin; değilse faturaya 351 (İstisna olmayan diğer) kodu yazılır.</p>
      )}
      {type === 'IHRACKAYITLI' && (
        <p className="text-xs text-ink-500">KDV hesaplanıp faturada gösterilir ama tahsil edilmez: ödenecek tutar ve cari bakiye KDV hariç tutardır.{tax.exemptionCode === '702' ? ' 702 kodunda her kalemin ürün kartında GTİP olmalı.' : ''}</p>
      )}

      {type === 'TEVKIFAT' && (
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <label className="text-xs text-ink-500">Tevkifat kodu
            <select value={tax.withholdingCode ?? ''} onChange={e => {
              const w = WITHHOLDING_CODES.find(c => c.code === e.target.value);
              setTax(x => ({ ...x, withholdingCode: w?.code ?? null, withholdingRate: w && w.rates.length === 1 ? w.rates[0] : null, exemptionNote: null }));
            }} className={input} data-testid="einvoice-withholding-code">
              <option value="">Seçin</option>
              {WITHHOLDING_CODES.map(c => <option key={c.code} value={c.code}>{c.code} · {c.name} ({c.rates.map(r => `${r}/10`).join(', ')})</option>)}
            </select>
          </label>
          <label className="text-xs text-ink-500">Oran
            <select value={tax.withholdingRate ?? ''} disabled={!wCode || wCode.rates.length < 2}
              onChange={e => setTax(x => ({ ...x, withholdingRate: e.target.value ? Number(e.target.value) : null, exemptionNote: null }))} className={input} data-testid="einvoice-withholding-rate">
              <option value="">—</option>
              {(wCode?.rates ?? [2, 3, 4, 5, 7, 9, 10]).map(r => <option key={r} value={r}>{r}/10</option>)}
            </select>
          </label>
        </div>
      )}

      {defaultNote !== null && (
        <label className="block text-xs text-ink-500">Faturaya yazılacak açıklama
          <textarea value={shownNote} rows={3} maxLength={1000} data-testid="einvoice-legal-note"
            onChange={e => setTax(x => ({ ...x, exemptionNote: e.target.value === defaultNote ? null : e.target.value }))}
            className={`${input} resize-y`} />
        </label>
      )}
      {type !== 'SATIS' && (
        <p className="text-[11px] text-ink-400">Kodlar ve oranlar GİB UBL-TR kod listesine göredir. İşleminize uyan kodu seçtiğinizden emin olun.</p>
      )}
    </div>
  );
}
