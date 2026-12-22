'use client';

// Çek düzenle: tarih, vade, seri no, banka, keşideci, borçlu, tutar, döviz, cari karşılığı, faturalı, açıklama.
// Tahsil edilmiş ya da tedarikçiye verilmiş çekte bağlı kayıt (kasa girişi / tedarikçi ödemesi) sunucuda birlikte
// düzelir (PUT /api/cek/[id]). Makbuzu kesilmiş çekte tutar değişmez; diğer bilgiler değişir, makbuz yeniden kesilmelidir.
import { useState } from 'react';
import { Loader2, Save, X } from '@/app/components/icons';
import { toDateInputValue } from '@/lib/time';

export const BANKS = [
  'Akbank', 'Garanti BBVA', 'İş Bankası', 'Yapı Kredi', 'Ziraat Bankası',
  'Halkbank', 'VakıfBank', 'DenizBank', 'QNB Finansbank', 'Türkiye Finansbank',
  'Fibabanka', 'TEB', 'HSBC', 'ING', 'Şekerbank', 'Odeabank',
  'Kuveyt Türk', 'Albaraka Türk', 'Ziraat Katılım', 'Vakıf Katılım',
];

export type EditableCek = {
  id: string; borclu: string; cekSahibi?: string | null; seriNo?: string | null; bankasi?: string | null;
  islemTarihi: string | Date; vadesi: string | Date; tutar: number; currency: string;
  customerAmount?: number | null; customerCurrency?: string | null; customerId?: string | null; supplierId?: string | null;
  durum?: string; faturali?: boolean; aciklama?: string | null; paymentId?: string | null;
  kurTakip?: boolean; kurDoviz?: string | null; kurAlisKuru?: number | null;
};

const num = (s: string) => { const t = String(s).trim(); return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t); };
const str = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','));
const input = 'w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none bg-white';
const label = 'block text-xs font-medium text-ink-500 mb-1';

export default function CekEditModal({ cek, onClose, onSaved }: { cek: EditableCek; onClose: () => void; onSaved: () => void }) {
  const init = {
    islemTarihi: toDateInputValue(new Date(cek.islemTarihi)), vadesi: toDateInputValue(new Date(cek.vadesi)),
    seriNo: cek.seriNo ?? '', bankasi: cek.bankasi ?? '', cekSahibi: cek.cekSahibi ?? '', borclu: cek.borclu ?? '',
    tutar: str(cek.tutar), currency: cek.currency || 'TRY', customerAmount: str(cek.customerAmount),
    faturali: !!cek.faturali, aciklama: cek.aciklama ?? '', paymentAmount: '',
    kurTakip: !!cek.kurTakip, kurDoviz: cek.kurDoviz || 'USD', kurAlisKuru: str(cek.kurAlisKuru),
  };
  const [form, setForm] = useState(init);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof typeof init>(k: K, v: (typeof init)[K]) => setForm(f => ({ ...f, [k]: v }));
  const cross = !!cek.customerCurrency && form.currency !== cek.customerCurrency;
  const given = cek.durum === 'TEDARIKCI_VERILDI';
  const collected = cek.durum === 'ODENDI';
  const currencyChanged = form.currency !== init.currency;

  const save = async () => {
    setBusy(true); setError('');
    // Yalnız değişen alanlar gönderilir (makbuzlu çekte değişmeyen tutar engel olmasın)
    const body: Record<string, unknown> = {};
    (['islemTarihi', 'vadesi', 'seriNo', 'bankasi', 'cekSahibi', 'borclu', 'aciklama', 'currency'] as const).forEach(k => {
      if (form[k] !== init[k]) body[k] = form[k];
    });
    if (form.faturali !== init.faturali) body.faturali = form.faturali;
    if (form.tutar !== init.tutar) body.tutar = num(form.tutar);
    if (form.kurTakip !== init.kurTakip || form.kurDoviz !== init.kurDoviz || form.kurAlisKuru !== init.kurAlisKuru) {
      body.kurTakip = form.kurTakip && form.currency === 'TRY';
      if (body.kurTakip) { body.kurDoviz = form.kurDoviz; body.kurAlisKuru = form.kurAlisKuru.trim() ? num(form.kurAlisKuru) : null; }
    }
    if (cross && form.customerAmount !== init.customerAmount) body.customerAmount = form.customerAmount ? num(form.customerAmount) : null;
    if (form.paymentAmount.trim()) body.paymentAmount = num(form.paymentAmount);
    if (Object.keys(body).length === 0) { onClose(); return; }
    const r = await fetch(`/api/cek/${cek.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { onSaved(); onClose(); return; }
    setError(j.error || 'Kaydedilemedi');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white sm:rounded-2xl rounded-t-2xl shadow-2xl w-full max-w-lg border border-ink-200/80 max-h-[92vh] overflow-y-auto" role="dialog" aria-label="Çeki düzenle">
        <div className="bg-brand-700 sm:rounded-t-2xl rounded-t-2xl px-5 py-4 flex items-center justify-between sticky top-0">
          <h3 className="text-white font-semibold">Çeki düzenle{cek.seriNo ? ` · No ${cek.seriNo}` : ''}</h3>
          <button onClick={onClose} className="text-white/80 hover:text-white" aria-label="Kapat"><X className="w-5 h-5" /></button>
        </div>
        <form onSubmit={e => { e.preventDefault(); void save(); }} className="p-5 grid grid-cols-2 gap-3">
          {(given || collected) && (
            <p className="col-span-2 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">
              {given ? 'Tedarikçiye verilmiş çek: tedarikçi ödemesi ve notu da güncellenir.' : 'Tahsil edilmiş çek: kasa / banka girişi ve bakiye de güncellenir.'}
            </p>
          )}
          <div><label className={label} htmlFor="ce-date">İşlem tarihi</label>
            <input id="ce-date" type="date" value={form.islemTarihi} onChange={e => set('islemTarihi', e.target.value)} className={input} /></div>
          <div><label className={label} htmlFor="ce-vade">Vade</label>
            <input id="ce-vade" type="date" value={form.vadesi} onChange={e => set('vadesi', e.target.value)} className={input} data-testid="ce-vade" /></div>
          <div><label className={label} htmlFor="ce-no">Seri no</label>
            <input id="ce-no" value={form.seriNo} onChange={e => set('seriNo', e.target.value)} className={input} data-testid="ce-no" /></div>
          <div><label className={label} htmlFor="ce-bank">Banka</label>
            <input id="ce-bank" list="ce-banks" value={form.bankasi} onChange={e => set('bankasi', e.target.value)} className={input} />
            <datalist id="ce-banks">{BANKS.map(b => <option key={b} value={b} />)}</datalist></div>
          <div><label className={label} htmlFor="ce-sahibi">Çek sahibi (keşideci)</label>
            <input id="ce-sahibi" value={form.cekSahibi} onChange={e => set('cekSahibi', e.target.value)} className={input} /></div>
          <div><label className={label} htmlFor="ce-borclu">Borçlu</label>
            <input id="ce-borclu" value={form.borclu} onChange={e => set('borclu', e.target.value)} className={input} /></div>
          <div><label className={label} htmlFor="ce-tutar">Tutar</label>
            <input id="ce-tutar" value={form.tutar} onChange={e => set('tutar', e.target.value)} inputMode="decimal" className={`${input} text-right font-semibold`} data-testid="ce-tutar" /></div>
          <div><label className={label} htmlFor="ce-cur">Döviz</label>
            <select id="ce-cur" value={form.currency} onChange={e => set('currency', e.target.value)} className={input}>
              {['TRY', 'USD', 'EUR'].map(c => <option key={c}>{c}</option>)}
            </select></div>
          {cross && (
            <div className="col-span-2"><label className={label} htmlFor="ce-cust">Müşteri karşılığı ({cek.customerCurrency})</label>
              <input id="ce-cust" value={form.customerAmount} onChange={e => set('customerAmount', e.target.value)} inputMode="decimal" className={`${input} text-right`} /></div>
          )}
          {given && (currencyChanged || form.tutar !== init.tutar) && (
            <div className="col-span-2"><label className={label} htmlFor="ce-pay">Tedarikçi hesabına yazılacak tutar (boş: kurla hesaplanır)</label>
              <input id="ce-pay" value={form.paymentAmount} onChange={e => set('paymentAmount', e.target.value)} inputMode="decimal" className={`${input} text-right`} /></div>
          )}
          {!cek.supplierId && (
            <label className="col-span-2 flex items-center gap-2 text-sm text-ink-700">
              <input type="checkbox" checked={form.faturali} onChange={e => set('faturali', e.target.checked)} /> Faturalı (makbuz kesilecek)
            </label>
          )}
          {!cek.supplierId && form.currency === 'TRY' && (
            <>
              <label className="col-span-2 flex items-center gap-2 text-sm text-ink-700">
                <input type="checkbox" checked={form.kurTakip} onChange={e => set('kurTakip', e.target.checked)} data-testid="ce-kur-takip" /> Kur takipli
              </label>
              {form.kurTakip && (
                <>
                  <div><label className={label} htmlFor="ce-kur-doviz">Döviz</label>
                    <select id="ce-kur-doviz" value={form.kurDoviz} onChange={e => set('kurDoviz', e.target.value)} className={input}>
                      <option>USD</option><option>EUR</option>
                    </select></div>
                  <div><label className={label} htmlFor="ce-kur-alis">Alış kuru (boş: o günün kuru)</label>
                    <input id="ce-kur-alis" value={form.kurAlisKuru} onChange={e => set('kurAlisKuru', e.target.value)} inputMode="decimal" className={`${input} text-right`} /></div>
                </>
              )}
            </>
          )}
          <div className="col-span-2"><label className={label} htmlFor="ce-acik">Açıklama</label>
            <input id="ce-acik" value={form.aciklama} onChange={e => set('aciklama', e.target.value)} className={input} /></div>
          {error && <p role="alert" className="col-span-2 text-sm text-red-600">{error}</p>}
          <div className="col-span-2 flex gap-3 pt-1">
            <button type="button" onClick={onClose} className="flex-1 py-2 border border-ink-200 rounded-lg text-sm text-ink-600 hover:bg-ink-50">Vazgeç</button>
            <button type="submit" disabled={busy} data-testid="ce-save"
              className="flex-1 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Kaydet
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
