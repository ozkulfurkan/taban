'use client';

import { shownLine } from '@/lib/pack';
import { useEffect, useState } from 'react';
import DocTotalsRows, { linePrice } from '@/app/components/doc-totals-rows';
import { purchaseTotalRows } from '@/lib/doc-totals-rows';
import AppShell from '@/app/components/app-shell';
import { Plus, Loader2, ShoppingCart, Building2, Printer, Trash2, Package, Search, X, AlertTriangle } from '@/app/components/icons';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { matchesText } from '@/lib/search';
import { purchaseLineUnit } from '@/lib/material-units';

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  DRAFT:     { label: 'Taslak',    color: 'bg-ink-100 text-ink-600' },
  PENDING:   { label: 'Bekliyor',  color: 'bg-yellow-100 text-yellow-700' },
  PARTIAL:   { label: 'Kısmi',     color: 'bg-brand-100 text-brand-800' },
  PAID:      { label: 'Ödendi',    color: 'bg-emerald-100 text-emerald-700' },
  CANCELLED: { label: 'İptal',     color: 'bg-red-100 text-red-600' },
};

export default function PurchasesListPage() {
  const router = useRouter();
  const supplierIdParam = useSearchParams()?.get('supplierId') ?? null;
  const [purchases, setPurchases] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<{ message: string; onConfirm: () => void } | null>(null);

  const load = () => {
    setLoading(true);
    fetch('/api/purchases')
      .then(r => r.json())
      .then(d => setPurchases(Array.isArray(d) ? d : []))
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const toggle = (id: string) => setExpandedId(prev => prev === id ? null : id);

  const handleDelete = (id: string, no: string) => {
    setConfirmModal({ message: `"${no || id}" silinecek.`, onConfirm: async () => {
      await fetch(`/api/purchases/${id}`, { method: 'DELETE' });
      setPurchases(prev => prev.filter(p => p.id !== id));
    }});
  };

  const filtered = purchases.filter(p => {
    if (supplierIdParam && p.supplierId !== supplierIdParam) return false;
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      return (
        matchesText(p.invoiceNo, q) ||
        matchesText(p.supplier?.name, q)
      );
    }
    return true;
  });

  return (
    <AppShell>
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="page-title">Alışlar</h1>
            <p className="text-ink-500 text-sm">{filtered.length} alış faturası</p>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            {/* Search */}
            <div className="flex items-center gap-2 border border-ink-200 rounded-lg bg-white px-3 py-1.5 shadow-sm">
              <Search className="w-4 h-4 text-ink-400 flex-shrink-0" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Tedarikçi veya belge no..."
                className="text-sm outline-none w-44 placeholder:text-ink-300"
              />
              {search && (
                <button onClick={() => setSearch('')} className="text-ink-300 hover:text-ink-500">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <Link href="/purchases/incoming" data-testid="incoming-link"
              className="flex items-center gap-2 px-4 py-2 bg-white border border-ink-200 hover:bg-ink-50 text-ink-700 rounded-lg font-medium transition-colors shadow-sm text-sm">
              <Package className="w-4 h-4" /> Gelen e-Belgeler
            </Link>
            <Link href="/purchases/new"
              className="flex items-center gap-2 px-4 py-2 bg-brand-700 hover:bg-brand-800 text-white rounded-lg font-medium transition-colors shadow-sm text-sm">
              <Plus className="w-4 h-4" /> Yeni Alış
            </Link>
          </div>
        </div>

        {supplierIdParam && (
          <div className="flex flex-wrap items-center gap-3 bg-brand-50 border border-brand-200 rounded-xl px-4 py-2.5" data-testid="party-filter">
            <Link href={`/suppliers/${supplierIdParam}`} data-testid="back-to-party"
              className="flex items-center gap-1 px-3 py-1 bg-white border border-brand-200 hover:bg-brand-100 text-brand-800 rounded-lg text-xs font-medium transition-colors">
              ← Tedarikçi sayfasına dön
            </Link>
            <span className="text-sm text-brand-900 font-medium">
              Tedarikçi: {purchases.find(p => p.supplierId === supplierIdParam)?.supplier?.name ?? ''}
            </span>
            <Link href="/purchases" className="ml-auto flex items-center gap-1 px-3 py-1 bg-brand-100 hover:bg-brand-200 text-brand-800 rounded-lg text-xs font-medium transition-colors">
              ✕ Tüm alışlar
            </Link>
          </div>
        )}

        {/* Table */}
        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="w-8 h-8 animate-spin text-brand-700" /></div>
        ) : !filtered.length ? (
          <div className="text-center py-16 bg-white rounded-xl shadow-card border border-ink-200/80">
            <Package className="w-12 h-12 text-ink-200 mx-auto mb-3" />
            <p className="text-ink-400 text-sm">
              {search.length >= 3 ? 'Arama sonucu bulunamadı' : 'Henüz alış faturası yok'}
            </p>
          </div>
        ) : (
          <>
          {/* B-10: telefonda kart görünümü */}
          <div className="sm:hidden space-y-2" data-testid="mobile-cards">
            {filtered.map(p => (
              <Link key={p.id} href={`/purchases/${p.id}`} className="block bg-white rounded-xl border border-ink-200 shadow-card px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-ink-800 truncate">{p.supplier?.name ?? '—'}</p>
                    <p className="text-xs text-ink-500 mt-0.5">{p.invoiceNo || '—'}{p.incomingDocument ? ' · e-Fatura' : ''}{p.isReturn ? ' · İade' : ''}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className={`font-semibold tabular-nums ${p.isReturn ? 'text-red-600' : 'text-ink-800'}`}>{p.isReturn ? '−' : ''}{Math.abs(p.total).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span className="text-xs font-normal text-ink-400">{p.currency}</span></p>
                    <p className="text-xs text-ink-400">{new Date(p.date).toLocaleDateString('tr-TR')}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
          <div className="hidden sm:block bg-white rounded-xl shadow-card overflow-hidden border border-ink-200">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-ink-50 text-ink-500 text-[11px] font-semibold uppercase tracking-[0.08em] border-b border-ink-200">
                  <th className="w-10 px-3 py-3" />
                  <th className="px-4 py-3 text-left">Tarih</th>
                  <th className="px-4 py-3 text-left">Tedarikçi</th>
                  <th className="px-4 py-3 text-left">Belge No</th>
                  <th className="px-4 py-3 text-right">Tutar</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(p => {
                  const isOpen = expandedId === p.id;
                  return (
                    <>
                      {/* Main row */}
                      <tr
                        key={p.id}
                        onClick={() => toggle(p.id)}
                        className={`border-b border-ink-100 cursor-pointer transition-colors ${isOpen ? 'bg-ink-50' : 'hover:bg-ink-50/60'}`}
                      >
                        <td className="px-3 py-3 text-center">
                          <span className={`inline-flex items-center justify-center w-5 h-5 rounded-full border-2 text-xs font-bold ${
                            isOpen ? 'border-ink-500 text-ink-600 bg-ink-100' : 'border-ink-400 text-ink-500'
                          }`}>
                            {isOpen ? '−' : '+'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-ink-600 whitespace-nowrap">
                          <div>{new Date(p.date).toLocaleDateString('tr-TR')}</div>
                          <div className="text-xs text-ink-400">{new Date(p.date).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</div>
                        </td>
                        <td className="px-4 py-3 font-medium text-ink-800">{p.supplier?.name ?? '—'}</td>
                        <td className="px-4 py-3 text-ink-600 whitespace-nowrap">
                          {p.invoiceNo || '—'}
                          {p.incomingDocument && <span className="ml-2 px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-semibold align-middle" data-testid="purchase-efatura-badge">e-Fatura</span>}
                          {p.isReturn && <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-semibold uppercase align-middle">İade</span>}
                        </td>
                        <td className={`px-4 py-3 text-right font-semibold whitespace-nowrap ${p.isReturn ? 'text-amber-700' : 'text-ink-800'}`}>
                          {p.isReturn ? '−' : ''}{p.total.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          <span className="text-xs font-normal text-ink-400 ml-1">{p.currency}</span>
                        </td>
                      </tr>

                      {/* Expanded row */}
                      {isOpen && (
                        <tr key={`${p.id}-expanded`} className="border-b border-ink-200 bg-ink-50">
                          <td colSpan={5} className="px-6 py-4">
                            {/* Action buttons */}
                            <div className="flex flex-wrap gap-2 mb-4">
                              <Link
                                href={`/purchases/${p.id}`}
                                onClick={e => e.stopPropagation()}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-500 hover:bg-red-600 text-white rounded-lg text-xs font-medium transition-colors"
                              >
                                <ShoppingCart className="w-3.5 h-3.5" /> Alış ekranına git
                              </Link>
                              <Link
                                href={`/suppliers/${p.supplierId}`}
                                onClick={e => e.stopPropagation()}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg text-xs font-medium transition-colors"
                              >
                                <Building2 className="w-3.5 h-3.5" /> Tedarikçi ekranına git
                              </Link>
                              <Link
                                href={`/purchases/${p.id}`}
                                onClick={e => e.stopPropagation()}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-500 hover:bg-brand-600 text-white rounded-lg text-xs font-medium transition-colors"
                              >
                                <Printer className="w-3.5 h-3.5" /> Yazdır
                              </Link>
                              <button
                                onClick={e => { e.stopPropagation(); handleDelete(p.id, p.invoiceNo); }}
                                className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-red-50 text-red-500 border border-red-200 rounded-lg text-xs font-medium transition-colors ml-auto"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Sil
                              </button>
                            </div>

                            {/* Materials table */}
                            {p.purchaseMaterials && p.purchaseMaterials.length > 0 && (
                              <table className="w-full text-sm border border-ink-200 rounded-lg overflow-hidden mb-3">
                                <thead>
                                  <tr className="bg-white border-b border-ink-200">
                                    <th className="px-4 py-2 text-left text-xs font-semibold text-ink-600">Ürün/Hizmet</th>
                                    <th className="px-4 py-2 text-right text-xs font-semibold text-ink-600">Fiyat</th>
                                    <th className="px-4 py-2 text-right text-xs font-semibold text-ink-600">Tutar (KDV Hariç)</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-ink-100 bg-white">
                                  {p.purchaseMaterials.map((pm: any) => {
                                    const shown = shownLine({ quantity: pm.kgAmount ?? 0, unitPrice: pm.pricePerKg ?? 0, unit: purchaseLineUnit(pm), entered: pm.entered });
                                    const tutar = shown.quantity * shown.unitPrice;
                                    return (
                                      <tr key={pm.id}>
                                        <td className="px-4 py-2.5 text-ink-700">
                                          <span className="text-ink-400 mr-1">{shown.quantity.toLocaleString('tr-TR')} {shown.unit}</span>
                                          {pm.material?.name ?? (pm.product ? `${pm.product.name}${pm.product.code ? ` [${pm.product.code}]` : ''}` : '—')}
                                          {pm.subcontractor && (
                                            <span className="ml-2 text-xs text-amber-600">→ {pm.subcontractor.name}</span>
                                          )}
                                        </td>
                                        <td className="px-4 py-2.5 text-right text-ink-600">
                                          {shown.unitPrice ? linePrice(shown.unitPrice) : '—'}
                                        </td>
                                        <td className="px-4 py-2.5 text-right font-medium text-ink-800">
                                          {tutar > 0 ? tutar.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                                <DocTotalsRows rows={purchaseTotalRows(p)} currency={p.currency} pad="px-4" />
                              </table>
                            )}

                          </td>
                        </tr>
                      )}
                    </>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>
      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setConfirmModal(null)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-ink-200/80">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <h3 className="font-semibold text-ink-800 mb-1">Emin misiniz?</h3>
                <p className="text-sm text-ink-600 whitespace-pre-line">{confirmModal.message}</p>
              </div>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setConfirmModal(null)} className="flex-1 py-2 border border-ink-200 text-ink-600 rounded-lg text-sm hover:bg-ink-50">İptal</button>
              <button onClick={() => { const fn = confirmModal.onConfirm; setConfirmModal(null); fn(); }} className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium">Tamam</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
