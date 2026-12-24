'use client';

// Cari ödeme hareketleri tablosu: müşteri sayfasında tahsilatlar + alınan çekler, tedarikçi sayfasında ödemeler.
// Çek satırında vade görünür; Düzenle / Sil / İade et (çek iade makbuzu kesilir) buradan yapılır.
// Cari detayında ilk N satır + "Tümünü gör"; /customers/[id]/odemeler ve /suppliers/[id]/odemeler sayfalarında hepsi.
import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Pencil, RotateCcw, Trash2 } from '@/app/components/icons';
import { formatDate } from '@/lib/time';
import { parsePaymentNotes, returnSide } from '@/lib/receipt-doc';
import PaymentEditModal, { type EditablePayment } from '@/app/components/payment-edit-modal';
import CekEditModal, { type EditableCek } from '@/app/components/cek-edit-modal';
import { ReturnModal } from '@/app/cek-portfolyo/bulk-modals';

const fmt = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DURUM_LABEL: Record<string, string> = {
  PORTFOY: 'Portföyde', BANKAYA_VERILDI: 'Bankada', TEDARIKCI_VERILDI: 'Tedarikçiye verildi', ODENDI: 'Tahsil edildi',
  KARSILIKS: 'Karşılıksız', IPTAL: 'İptal', IADE: 'İade edildi',
};
const iconBtn = 'p-2 sm:p-1 rounded transition-all sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100';

type Side = 'customer' | 'supplier';

/** Tedarikçi çek ödemesinin çek kaydı: bağlı (paymentId) ya da eski kayıtta seri no + tutar ile */
export function chequeOfPayment(p: any, cekler: any[]) {
  if (p.method !== 'Çek') return null;
  const linked = cekler.find(c => c.paymentId === p.id);
  if (linked) return linked;
  const seriNo = parsePaymentNotes(p.notes).cekNo;
  const amount = p.originalAmount ?? p.amount;
  return cekler.find(c => !c.paymentId && Math.abs(c.tutar - amount) < 0.005 && (!seriNo || c.seriNo === seriNo)
    && (c.durum === 'TEDARIKCI_VERILDI' || c.islem === 'Tedarikçiye Verilen Çek Kaydı')) ?? null;
}

function badge(row: any, side: Side) {
  const m = row.method;
  const cls = 'text-xs font-semibold px-1.5 py-0.5 rounded-full';
  if (m === 'Borç Fişi' || m === 'Alacak Fişi') return <span className={`${cls} bg-ink-200 text-ink-600`}>{m}</span>;
  if (m === 'Bakiye Düzeltme') return <span className={`${cls} bg-yellow-100 text-yellow-700`}>Bakiye Düzeltme</span>;
  return side === 'customer'
    ? <span className={`${cls} bg-emerald-100 text-emerald-700`}>Tahsilat</span>
    : <span className={`${cls} bg-amber-100 text-amber-800`}>{m || 'Ödeme'}</span>;
}

/** Telefonda tarih sütunu yerine: Düzenle ve Sil ekrana sığsın */
function PhoneDate({ d }: { d: Date }) {
  return <span className="sm:hidden block text-xs text-ink-500 mb-0.5">{formatDate(d)}</span>;
}

function CekBadge({ vadesi, durum }: { vadesi?: string | Date | null; durum?: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full bg-brand-100 text-brand-800">Çek</span>
      {vadesi && <span className="text-xs text-ink-600 whitespace-nowrap" data-testid="cek-vade">Vade: {formatDate(vadesi)}</span>}
      {durum && DURUM_LABEL[durum] && <span className="text-[11px] text-ink-400 whitespace-nowrap">{DURUM_LABEL[durum]}</span>}
    </span>
  );
}

export default function PartyMovements({ side, party, payments, cekler, limit, fullHref, title, emptyText, onChanged }: {
  side: Side;
  party: { id: string; name: string; currency?: string | null };
  payments: any[];
  /** Müşteri: carinin çekleri (ayrı satır). Tedarikçi: tedarikçiye verilen çekler (çek ödemesi satırıyla eşlenir) */
  cekler: any[];
  /** Verilirse ilk N satır gösterilir ve "Tümünü gör" bağlantısı çıkar */
  limit?: number;
  fullHref?: string;
  title: string;
  emptyText: string;
  onChanged: () => void;
}) {
  const [editPayment, setEditPayment] = useState<EditablePayment | null>(null);
  const [editCek, setEditCek] = useState<EditableCek | null>(null);
  const [returning, setReturning] = useState<any | null>(null);
  const [confirm, setConfirm] = useState<{ message: string; onConfirm: () => Promise<void> } | null>(null);
  const [toast, setToast] = useState('');

  const flash = (t: string) => { setToast(t); setTimeout(() => setToast(''), 3500); };
  const fail = async (res: Response) => { if (!res.ok) alert((await res.json().catch(() => ({})))?.error || 'Silinemedi'); return res.ok; };

  const deletePayment = (p: any) => setConfirm({
    message: p.method === 'Çek'
      ? (side === 'supplier' ? 'Bu çek ödemesi silinecek; ciro edilen müşteri çeki portföye geri döner. Emin misiniz?' : 'Bu çek ödemesi silinecek ve çek portföye geri dönecek. Emin misiniz?')
      : 'Bu ödeme silinecek. Emin misiniz?',
    onConfirm: async () => {
      const ok = await fail(await fetch(`/api/payments/${p.id}`, { method: 'DELETE' }));
      if (ok && p.method === 'Çek') flash('Çek portföye döndürüldü');
      onChanged();
    },
  });
  const deleteCek = (c: any) => setConfirm({
    message: 'Bu çek kaydı silinecek ve portföyden çıkarılacak.',
    onConfirm: async () => { await fail(await fetch(`/api/cek/${c.id}`, { method: 'DELETE' })); onChanged(); },
  });

  const rows = side === 'customer'
    ? [
      ...payments.map(p => ({ _type: 'payment', _date: new Date(p.date), ...p })),
      ...cekler.map(c => ({ _type: 'cek', _date: new Date(c.islemTarihi), ...c })),
    ].sort((a, b) => b._date.getTime() - a._date.getTime())
    : payments.map(p => ({ _type: 'payment', _date: new Date(p.date), ...p, _cek: chequeOfPayment(p, cekler) }));
  const shown = limit ? rows.slice(0, limit) : rows;

  // İade edilmiş, iptal ya da tahsil/ödenmiş çek yeniden iade edilmez
  const canReturn = (c: any) => !!c && !['IADE', 'IPTAL', 'ODENDI'].includes(c.durum) && returnSide(c) === side;
  const actions = (opts: { onEdit: () => void; onDelete: () => void; cek?: any }) => (
    <span className="inline-flex items-center justify-end gap-0.5 whitespace-nowrap">
      <button onClick={opts.onEdit} aria-label="Düzenle" title="Düzenle" data-testid={opts.cek && side === 'customer' ? 'cek-edit' : 'payment-edit'}
        className={`${iconBtn} text-ink-400 hover:text-brand-700 hover:bg-brand-50`}>
        <Pencil className="w-3.5 h-3.5" />
      </button>
      <button onClick={opts.onDelete} aria-label="Sil" title="Sil" data-testid={opts.cek && side === 'customer' ? 'cek-delete' : 'payment-delete'}
        className={`${iconBtn} text-red-400 hover:text-red-600 hover:bg-red-50`}>
        <Trash2 className="w-3.5 h-3.5" />
      </button>
      {canReturn(opts.cek) && (
        <button onClick={() => setReturning(opts.cek)} aria-label="İade et" title="İade et (çek iade makbuzu)" data-testid="cek-return"
          className={`${iconBtn} text-violet-500 hover:text-violet-700 hover:bg-violet-50`}>
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      )}
    </span>
  );

  return (
    <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80" data-testid="party-movements">
      <div className="flex items-center justify-between px-5 py-3 bg-ink-50 border-b border-ink-200">
        <h2 className="section-title">{title}</h2>
        {limit && fullHref && rows.length > 0 && (
          <Link href={fullHref} className="text-xs text-brand-700 hover:underline font-medium" data-testid="movements-all">Tümünü gör →</Link>
        )}
      </div>
      {!rows.length ? (
        <div className="py-8 text-center text-ink-400 text-sm">{emptyText}</div>
      ) : (
        <>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-ink-500 font-medium border-b bg-ink-50">
                <th className="hidden sm:table-cell px-4 py-2 text-left">Tarih</th>
                <th className="px-3 sm:px-4 py-2 text-left">Tip</th>
                <th className="px-2 sm:px-4 py-2 text-right">Tutar</th>
                <th className="px-2 py-2 w-8"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {shown.map((row: any) => {
                if (row._type === 'cek') {
                  return (
                    <tr key={row.id} className="bg-brand-50/40 group" data-testid="cek-row">
                      <td className="hidden sm:table-cell px-4 py-2.5 text-ink-500 whitespace-nowrap">{formatDate(row._date)}</td>
                      <td className="px-3 sm:px-4 py-2.5"><PhoneDate d={row._date} /><CekBadge vadesi={row.vadesi} durum={row.durum} /></td>
                      <td className="px-2 sm:px-4 py-2.5 text-right font-semibold text-brand-800">
                        {row.customerAmount != null ? (
                          <>
                            {fmt(row.customerAmount)}<span className="text-xs font-normal text-ink-400 ml-1">{party.currency}</span>
                            <span className="text-xs text-ink-400 ml-1">({fmt(row.tutar)} {row.currency})</span>
                          </>
                        ) : (<>{fmt(row.tutar)}<span className="text-xs font-normal text-ink-400 ml-1">{row.currency}</span></>)}
                      </td>
                      <td className="px-2 py-2.5 text-right">{actions({ onEdit: () => setEditCek(row), onDelete: () => deleteCek(row), cek: row })}</td>
                    </tr>
                  );
                }
                const isCek = row.method === 'Çek';
                const vade = isCek ? (row._cek?.vadesi ?? parsePaymentNotes(row.notes).dueDate) : null;
                const fis = row.method === 'Borç Fişi' || row.method === 'Alacak Fişi';
                const bg = fis ? 'bg-ink-100/60' : row.method === 'Bakiye Düzeltme' ? 'bg-yellow-50/60' : isCek ? 'bg-brand-50/40' : '';
                const note = side === 'supplier' && !isCek ? row.notes : isCek ? parsePaymentNotes(row.notes).rest.join(' · ') : '';
                return (
                  <tr key={row.id} className={`group ${bg}`} data-testid={isCek ? 'cek-row' : 'payment-row'}>
                    <td className="hidden sm:table-cell px-4 py-2.5 text-ink-500 whitespace-nowrap">{formatDate(row._date)}</td>
                    <td className="px-3 sm:px-4 py-2.5">
                      <PhoneDate d={row._date} />
                      {isCek ? <CekBadge vadesi={vade} durum={row._cek?.durum} /> : badge(row, side)}
                      {note && <span className="block text-xs text-ink-400 mt-0.5 break-words">{note}</span>}
                    </td>
                    <td className={`px-2 sm:px-4 py-2.5 text-right font-semibold ${side === 'customer' ? 'text-emerald-600' : 'text-brand-700'}`}>
                      {fmt(row.amount)}<span className="text-xs font-normal text-ink-400 ml-1">{row.currency}</span>
                      {row.originalAmount != null && row.originalCurrency && row.originalCurrency !== row.currency && (
                        <span className="block text-xs font-normal text-ink-400">({fmt(row.originalAmount)} {row.originalCurrency})</span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right">{actions({ onEdit: () => setEditPayment(row), onDelete: () => deletePayment(row), cek: row._cek })}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {limit && fullHref && rows.length > limit && (
            <div className="px-4 py-3 border-t text-center">
              <Link href={fullHref} className="text-sm text-brand-700 hover:text-brand-800 font-medium">
                Tümünü gör ({rows.length} kayıt)
              </Link>
            </div>
          )}
        </>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-brand-700 text-white rounded-xl shadow-xl px-5 py-3" role="status">
          <p className="font-semibold text-sm">✓ {toast}</p>
          <p className="text-xs text-brand-100">Çek portföy ekranında görüntülenebilir</p>
        </div>
      )}
      {editPayment && <PaymentEditModal payment={editPayment} onClose={() => setEditPayment(null)} onSaved={onChanged} />}
      {editCek && <CekEditModal cek={editCek} onClose={() => setEditCek(null)} onSaved={onChanged} />}
      {returning && <ReturnModal cekler={[returning]} onClose={() => setReturning(null)} onDone={onChanged} />}
      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setConfirm(null)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-ink-200/80" role="dialog" aria-label="Onay">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <h3 className="font-semibold text-ink-800 mb-1">Emin misiniz?</h3>
                <p className="text-sm text-ink-600 whitespace-pre-line">{confirm.message}</p>
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setConfirm(null)} className="flex-1 py-2 border border-ink-200 text-ink-600 rounded-lg text-sm hover:bg-ink-50">İptal</button>
              <button onClick={() => { const fn = confirm.onConfirm; setConfirm(null); void fn(); }} data-testid="confirm-ok"
                className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium">Tamam</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
