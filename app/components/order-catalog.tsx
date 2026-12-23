'use client';

import { companyProfile } from '@/lib/company-profile';
import { useSession } from 'next-auth/react';
import { defaultSizes } from '@/lib/sizes';
import { useEffect, useState } from 'react';
import { Loader2, Package, Plus, ShoppingCart, Trash2, Send, ChevronUp } from '@/app/components/icons';
import { usePortalText } from '@/lib/i18n/portal';
import DecimalInput from '@/app/components/decimal-input';
import { cleanQuantity, formatQty, isPairUnit, orderUnit, unitDecimals } from '@/lib/order-units';
import SolesPanel from '@/app/components/soles-panel';
import { DEFAULT_SHORE_LEVEL, DEFAULT_SHORE_VALUE, SHORE_LEVELS, SHORE_NOTE, cleanShore, variantText } from '@/lib/shore';

interface Product {
  id: string;
  code: string | null;
  name: string;
  description: string | null;
  sizes: string[];
  unit?: string | null;
  /** Sunucu hesaplar: bedenle mi miktarla mı istenir, shore sorulur mu (satıcının firma tipine göre) */
  sized?: boolean;
  shore?: boolean;
  /** Alıcının bu ürünü daha önce alması (sipariş + fatura); sunucu sıralar, en son alınan üstte */
  purchased?: { count: number; lastAt: string } | null;
  /** Fotoğraf sürümü (yoksa fotoğraf yok): {catalogUrl}/{id}/image */
  imageUpdatedAt?: string | null;
  /** Firma portalda fiyat gösterimini açtıysa: müşteriye özel ya da liste fiyatı */
  price?: { unitPrice: number; currency: string; special?: boolean } | null;
}

const money = (n: number, cur: string) => `${n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;

interface CartItem {
  cartId: string;
  productId: string;
  productCode: string;
  productName: string;
  availableSizes: string[];
  color: string;
  sizeDistribution: Record<string, number>;
  totalQuantity: number;
  unit: string;
  shoreLevel?: string;
  shoreValue?: number;
}

const sizedOf = (p: Product) => p.sized ?? isPairUnit(p.unit);
const shoreOf = (p: Product) => p.shore ?? !isPairUnit(p.unit);

// Katalog + sepet: portal müşterisi (/portal/catalog) ve bağlı SoleCost firması
// (/suppliers/:id/siparis) aynı ekranı kullanır; yalnızca veri adresleri değişir.
export default function OrderCatalog({ catalogUrl, orderUrl, onSubmitted, title, solesUrl, mapUrl }: {
  catalogUrl: string; orderUrl: string; onSubmitted: (order: { id: string }) => void; title?: string;
  /** Firma ağı: alıcının tabanları ve hammadde eşleştirme ("Tabanlarım" görünümü) */
  solesUrl?: string; mapUrl?: string;
}) {
  const { data: session } = useSession() || {};
  const buyer = companyProfile((session?.user as any)?.companyType);
  const mine = buyer.terms.mine;
  // Reçetesi olmayan al-sat firmasında kendi ürünlerinden sipariş görünümü yok
  const withSoles = !!solesUrl && !!mapUrl && (buyer.recipe || !buyer.productOptions);
  const [mode, setMode] = useState<'products' | 'soles'>('products');
  const { tp } = usePortalText();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeProductId, setActiveProductId] = useState<string | null>(null);
  const [orderColor, setOrderColor] = useState('');
  // Hammadde siparişinde renk yerine shore: seviye + değer (varsayılan 65, ±2)
  const [orderShoreLevel, setOrderShoreLevel] = useState<string>(DEFAULT_SHORE_LEVEL);
  const [orderShoreValue, setOrderShoreValue] = useState(String(DEFAULT_SHORE_VALUE));
  const [orderSizes, setOrderSizes] = useState<Record<string, number>>({});
  const [orderQty, setOrderQty] = useState('');
  const [formError, setFormError] = useState('');

  const [cart, setCart] = useState<CartItem[]>([]);
  const [deliveryDate, setDeliveryDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // Tahmini tutar: yalnızca fiyatı görünen ürünler, para birimi başına toplanır
  const cartEstimate = (() => {
    const sums: Record<string, number> = {};
    for (const i of cart) {
      const pr = products.find(p => p.id === i.productId)?.price;
      if (!pr) return null;
      sums[pr.currency] = (sums[pr.currency] ?? 0) + pr.unitPrice * i.totalQuantity;
    }
    const parts = Object.entries(sums).map(([c, n]) => money(n, c));
    return parts.length ? parts.join(' + ') : null;
  })();
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    fetch(catalogUrl)
      .then(r => r.json())
      .then(d => setProducts(Array.isArray(d) ? d : Array.isArray(d?.products) ? d.products : []))
      .finally(() => setLoading(false));
  }, [catalogUrl]);

  const getProductSizes = (product: Product) =>
    product.sizes && product.sizes.length > 0 ? product.sizes : defaultSizes(product.unit);

  const openOrderForm = (product: Product) => {
    setActiveProductId(product.id);
    setOrderColor('');
    setOrderShoreLevel(DEFAULT_SHORE_LEVEL);
    setOrderShoreValue(String(DEFAULT_SHORE_VALUE));
    setOrderSizes({});
    setOrderQty('');
    setFormError('');
  };

  const closeOrderForm = () => {
    setActiveProductId(null);
    setFormError('');
  };

  const addToCart = (product: Product) => {
    const unit = orderUnit(product.unit);
    // Sepette tek birim: farklı birimli ürünler ayrı siparişte gönderilir
    if (cart.length && cart[0].unit !== unit) {
      setFormError(`Sepette ${cart[0].unit} birimli ürün var. ${unit} birimli ürünü ayrı bir siparişte gönderin.`);
      return;
    }
    if (!sizedOf(product)) {
      // DecimalInput değeri noktalı ondalıkla tutar ("1250.5")
      const qty = cleanQuantity(Number(orderQty), unit);
      if (qty === null) {
        setFormError(unitDecimals(unit) ? `Geçerli bir miktar girin (${unit}).` : `Tam sayı bir miktar girin (${unit}).`);
        return;
      }
      const shore = shoreOf(product) ? cleanShore(orderShoreLevel, orderShoreValue) : null;
      if (shore && 'error' in shore) { setFormError(shore.error); return; }
      setCart(prev => [...prev, {
        cartId: Math.random().toString(36).slice(2),
        productId: product.id, productCode: product.code || '', productName: product.name,
        availableSizes: [], color: shoreOf(product) ? '' : orderColor.trim(), sizeDistribution: {}, totalQuantity: qty, unit, ...shore,
      }]);
      closeOrderForm();
      return;
    }
    if (isPairUnit(unit) && !orderColor.trim()) { setFormError('Renk girmelisiniz.'); return; }
    const sizes = getProductSizes(product);
    const total = sizes.reduce((s, sz) => s + (Number(orderSizes[sz]) || 0), 0);
    if (total === 0) { setFormError('En az 1 adet girmelisiniz.'); return; }

    setCart(prev => [...prev, {
      cartId: Math.random().toString(36).slice(2),
      productId: product.id,
      productCode: product.code || '',
      productName: product.name,
      availableSizes: sizes,
      color: orderColor.trim(),
      sizeDistribution: { ...orderSizes },
      totalQuantity: total,
      unit,
    }]);
    closeOrderForm();
  };

  const removeFromCart = (cartId: string) => setCart(prev => prev.filter(i => i.cartId !== cartId));

  const handleSubmit = async () => {
    if (cart.length === 0) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const orderItems = cart.map(item => ({
        productId: item.productId || null,
        productCode: item.productCode || '',
        productName: item.productName || '',
        color: item.color,
        sizeDistribution: item.sizeDistribution,
        totalQuantity: item.totalQuantity,
        ...(item.availableSizes.length ? {} : { quantity: item.totalQuantity, ...(item.shoreLevel ? { shoreLevel: item.shoreLevel, shoreValue: item.shoreValue } : {}) }),
      }));
      const res = await fetch(orderUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderItems,
          requestedDeliveryDate: deliveryDate || undefined,
          notes: notes || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSubmitError(data.error || tp('Bir hata oluştu.'));
        return;
      }
      onSubmitted(data);
    } finally {
      setSubmitting(false);
    }
  };

  return (
      <div className="space-y-6">
        <h1 className="page-title">{title ?? tp('Ürün Kataloğu')}</h1>

        {/* Firma ağı: "Ürünler | Tabanlarım" (tabandan sepete ekleyince ilgili ürünün formu açılır) */}
        {withSoles && (
          <div className="inline-flex rounded-lg border border-ink-200 bg-white p-0.5" role="tablist" data-testid="catalog-mode">
            {([['products', 'Ürünler'], ['soles', mine]] as const).map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
                className={`px-4 py-1.5 rounded-md text-sm font-medium ${mode === k ? 'bg-ink-800 text-white' : 'text-ink-600 hover:bg-ink-100'}`}>{label}</button>
            ))}
          </div>
        )}

        {withSoles && mode === 'soles' ? (
          <SolesPanel sole={mine === 'Tabanlarım'} solesUrl={solesUrl!} mapUrl={mapUrl!} products={products}
            onAdd={id => {
              const p = products.find(x => x.id === id);
              if (!p) return;
              setMode('products');
              openOrderForm(p);
              setTimeout(() => document.getElementById(`catalog-card-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
            }} />
        ) : loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-ink-400" />
          </div>
        ) : products.length === 0 ? (
          <div className="bg-white rounded-xl p-12 text-center shadow-card border border-ink-200/80">
            <Package className="w-12 h-12 text-ink-200 mx-auto mb-3" />
            <p className="text-ink-400 text-sm">{tp('Katalog henüz yüklenmedi.')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {products.map(product => {
              const isActive = activeProductId === product.id;
              const sizes = getProductSizes(product);
              const formTotal = sizes.reduce((s, sz) => s + (Number(orderSizes[sz]) || 0), 0);
              const unit = orderUnit(product.unit);
              const sized = sizedOf(product), shore = shoreOf(product), pair = isPairUnit(unit);

              return (
                <div key={product.id} id={`catalog-card-${product.id}`} className={`bg-white rounded-xl shadow-sm flex flex-col overflow-hidden transition-all ${isActive ? 'ring-2 ring-brand-600' : ''}`}>
                  {product.imageUpdatedAt && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`${catalogUrl}/${product.id}/image?v=${encodeURIComponent(product.imageUpdatedAt)}`} alt={product.name}
                      loading="lazy" className="w-full aspect-[4/3] object-cover bg-ink-100" data-testid={`catalog-image-${product.id}`} />
                  )}
                  <div className="p-5 flex flex-col gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 bg-brand-100 rounded-lg flex items-center justify-center flex-shrink-0">
                        <Package className="w-5 h-5 text-brand-700" />
                      </div>
                      <div className="flex-1 min-w-0">
                        {product.purchased && (
                          <p className="inline-flex items-center gap-1 mb-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold" data-testid={`catalog-purchased-${product.id}`}>
                            {tp('Daha önce aldınız')} · {new Date(product.purchased.lastAt).toLocaleDateString('tr-TR')}{product.purchased.count > 1 ? ` · ${product.purchased.count}×` : ''}
                          </p>
                        )}
                        {product.code && <p className="text-xs font-semibold text-brand-700 mb-0.5">{product.code}</p>}
                        <p className="font-semibold text-ink-800 text-sm leading-tight">{product.name}</p>
                        {product.description && <p className="text-xs text-ink-500 mt-1 line-clamp-2">{product.description}</p>}
                      </div>
                    </div>

                    {sized ? (
                      <div>
                        <p className="text-xs text-ink-400 mb-1.5">{tp(pair ? 'Mevcut Numaralar' : 'Mevcut Bedenler')}</p>
                        <div className="flex flex-wrap gap-1">
                          {sizes.map(sz => (
                            <span key={sz} className="px-2 py-0.5 bg-ink-100 text-ink-600 text-xs font-medium rounded-md">{sz}</span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-ink-500">{tp('Birim')}: <span className="font-semibold text-ink-700" data-testid={`catalog-unit-${product.id}`}>{unit}</span></p>
                    )}
                    {product.price && (
                      <p className="text-sm text-ink-700" data-testid={`catalog-price-${product.id}`}>
                        <b>{money(product.price.unitPrice, product.price.currency)}</b> <span className="text-xs text-ink-400">/ {unit}{product.price.special ? ` · ${tp('size özel')}` : ''}</span>
                      </p>
                    )}

                    <button
                      onClick={() => isActive ? closeOrderForm() : openOrderForm(product)}
                      className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-ink-100 text-ink-600 hover:bg-ink-200'
                          : 'bg-brand-700 hover:bg-brand-800 text-white'
                      }`}
                    >
                      {isActive
                        ? <><ChevronUp className="w-4 h-4" /> {tp('Kapat')}</>
                        : <><Plus className="w-4 h-4" /> {tp('Sipariş Ver')}</>}
                    </button>
                  </div>

                  {isActive && (
                    <div className="px-5 pb-5 border-t border-ink-100 pt-4 space-y-4">
                      {!shore ? (
                      <div>
                        <label className="block text-xs font-medium text-ink-600 mb-1">{tp(pair ? 'Renk *' : 'Renk (isteğe bağlı)')}</label>
                        <input
                          value={orderColor}
                          onChange={e => { setOrderColor(e.target.value); setFormError(''); }}
                          className="w-full px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none"
                          placeholder={tp('örn: Siyah')}
                          autoFocus
                        />
                      </div>
                      ) : (
                      <div className="space-y-2" data-testid={`catalog-shore-${product.id}`}>
                        <label className="block text-xs font-medium text-ink-600">{tp('Shore')} *</label>
                        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={tp('Shore')}>
                          {SHORE_LEVELS.map(l => (
                            <button key={l} type="button" role="radio" aria-checked={orderShoreLevel === l}
                              onClick={() => { setOrderShoreLevel(l); setFormError(''); }}
                              className={`py-2 rounded-lg text-sm font-medium border ${orderShoreLevel === l ? 'bg-brand-700 border-brand-700 text-white' : 'bg-white border-ink-200 text-ink-600 hover:bg-ink-50'}`}>
                              {tp(l)}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="text-xs text-ink-500" htmlFor={`shore-${product.id}`}>{tp('Shore değeri')}</label>
                          <input id={`shore-${product.id}`} inputMode="numeric" value={orderShoreValue}
                            onChange={e => { setOrderShoreValue(e.target.value.replace(/[^0-9]/g, '').slice(0, 3)); setFormError(''); }}
                            className="w-20 px-2 py-1.5 border border-ink-200 rounded-lg text-sm text-center focus:ring-2 focus:ring-brand-600 outline-none"
                            data-testid={`catalog-shore-value-${product.id}`} />
                        </div>
                        <p className="text-xs text-ink-400">{tp(SHORE_NOTE)}</p>
                      </div>
                      )}

                      {sized ? (
                      <div>
                        <label className="block text-xs font-medium text-ink-600 mb-2">{tp(pair ? 'Adet (Numaraya Göre)' : 'Adet (Bedene Göre)')}</label>
                        <div className="grid grid-cols-4 gap-1.5">
                          {sizes.map(sz => (
                            <div key={sz} className="flex flex-col items-center gap-0.5">
                              <span className="text-xs font-semibold text-ink-500">{sz}</span>
                              <DecimalInput
                               
                                min="0"
                                value={orderSizes[sz] || ''}
                                onChange={e => {
                                  setOrderSizes(prev => ({ ...prev, [sz]: parseInt(e.target.value) || 0 }));
                                  setFormError('');
                                }}
                                placeholder="0"
                                className="w-full text-center px-1 py-1.5 border border-ink-200 rounded text-sm focus:ring-2 focus:ring-brand-600 outline-none"
                              />
                            </div>
                          ))}
                        </div>
                        {formTotal > 0 && (
                          <p className="text-xs text-brand-700 font-medium mt-2 text-right">{tp('Toplam')}: {pair ? <>{formTotal} {tp('çift')}</> : formatQty(formTotal, unit)}</p>
                        )}
                      </div>
                      ) : (
                        <div>
                          <label className="block text-xs font-medium text-ink-600 mb-1">{tp('Miktar')} ({unit}) *</label>
                          <div className="flex items-center gap-2">
                            <DecimalInput
                              value={orderQty}
                              onChange={e => { setOrderQty(e.target.value); setFormError(''); }}
                              integer={!unitDecimals(unit)}
                              placeholder={unitDecimals(unit) ? '0,000' : '0'}
                              data-testid={`catalog-qty-${product.id}`}
                              className="flex-1 px-3 py-2 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none"
                            />
                            <span className="text-sm font-semibold text-ink-600">{unit}</span>
                          </div>
                        </div>
                      )}

                      {formError && <p className="text-xs text-red-600">{formError}</p>}

                      <button
                        onClick={() => addToCart(product)}
                        className="w-full flex items-center justify-center gap-2 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium transition-colors"
                      >
                        <ShoppingCart className="w-4 h-4" />
                        {tp('Sepete Ekle')}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Cart */}
        {cart.length > 0 && (
          <div className="bg-white rounded-xl shadow-card overflow-hidden border border-ink-200/80">
            <div className="px-5 py-4 border-b border-ink-100 flex items-center gap-2">
              <ShoppingCart className="w-5 h-5 text-brand-700" />
              <h2 className="font-semibold text-ink-800">{tp('Sepet')}</h2>
              <span className="ml-auto text-xs bg-brand-100 text-brand-800 font-semibold px-2 py-0.5 rounded-full">{cart.length} {tp('ürün')}</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-ink-50">
                  <tr>
                    {['Model', tp('Renk / Shore'), tp('Beden Dağılımı'), tp('Toplam'), ''].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-ink-500 uppercase tracking-wide">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {cart.map(item => (
                    <tr key={item.cartId} className="hover:bg-ink-50">
                      <td className="px-4 py-3">
                        {item.productCode && <span className="text-xs font-semibold text-brand-700 mr-1">{item.productCode}</span>}
                        <span className="font-medium text-ink-800">{item.productName}</span>
                      </td>
                      <td className="px-4 py-3 text-ink-600">{variantText(item) || '—'}</td>
                      <td className="px-4 py-3">
                        {!item.availableSizes.length ? <span className="text-xs text-ink-500">—</span> : null}
                        <div className="flex flex-wrap gap-1">
                          {item.availableSizes
                            .filter(sz => (item.sizeDistribution[sz] || 0) > 0)
                            .map(sz => (
                              <span key={sz} className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-brand-50 text-brand-800 text-xs rounded font-medium">
                                <span className="text-brand-500">{sz}</span>
                                <span>×{item.sizeDistribution[sz]}</span>
                              </span>
                            ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-bold text-ink-800 whitespace-nowrap">{formatQty(item.totalQuantity, item.unit)}</td>
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => removeFromCart(item.cartId)}
                          className="p-1.5 text-ink-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-ink-50">
                    <td colSpan={3} className="px-4 py-3 text-right text-sm font-semibold text-ink-600">{tp('Genel Toplam')}</td>
                    <td className="px-4 py-3 font-bold text-brand-800 whitespace-nowrap">
                      {formatQty(cart.reduce((s, i) => s + i.totalQuantity, 0), cart[0]?.unit)}
                      {cartEstimate && <span className="block text-xs font-medium text-ink-600" data-testid="cart-estimate">≈ {cartEstimate}</span>}
                    </td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="p-5 border-t border-ink-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-ink-600 mb-1.5">{tp('İstenen Termin Tarihi')}</label>
                <input type="date" value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)}
                  className="w-full px-3 py-2.5 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-600 mb-1.5">{tp('Notlar')}</label>
                <input value={notes} onChange={e => setNotes(e.target.value)} placeholder={tp('Ek notlar...')}
                  className="w-full px-3 py-2.5 border border-ink-200 rounded-lg text-sm focus:ring-2 focus:ring-brand-600 outline-none" />
              </div>
            </div>

            {submitError && (
              <div className="px-5 pb-3">
                <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{submitError}</p>
              </div>
            )}

            <div className="px-5 pb-5">
              <button data-submit onClick={handleSubmit} disabled={submitting}
                className="w-full flex items-center justify-center gap-2 py-3 bg-brand-700 hover:bg-brand-800 disabled:opacity-60 text-white rounded-xl font-semibold transition-colors">
                {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                {tp('Siparişleri Gönder')} ({cart.length} {tp('ürün')})
              </button>
            </div>
          </div>
        )}
      </div>
  );
}
