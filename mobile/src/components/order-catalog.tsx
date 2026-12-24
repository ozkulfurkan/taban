import { useQueryClient } from '@tanstack/react-query';
import { Stack, router, useNavigation, usePreventRemove } from 'expo-router';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { KeyboardScroll, KeyboardSheet } from '@/components/keyboard-modal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DateField } from './date-field';
import { PartColorPicker } from './part-color-picker';
import { colorSlots } from '@shared/part-colors';
import { ProductThumb } from '@/components/product-image';
import { Button, Empty, ErrorState, Field, ListRow, Loading, Segmented, T } from '@/components/ui';
import { SolesView } from '@/components/soles-view';
import { Spacing } from '@/constants/theme';
import { api } from '@/core/api';
import { afterDialog, confirm, notify } from '@/core/dialog';
import { formatDate } from '@/core/format';
import { DEFAULT_SHORE_LEVEL, DEFAULT_SHORE_VALUE, SHORE_LEVELS, SHORE_NOTE, cartItem, isPairUnit, orderBody, orderUnit, shoreOf, sizeSummary, sizesOf, unitDecimals, variantText, type CatalogProduct, type OrderItem } from '@/core/portal';
import { formatAmountInput } from '@/core/amount';
import { clearDraft, loadDraft, saveDraft } from '@/core/order-draft';
import { bump, cartFromOrder, cartKey, fillRange, lastOrderText, type CartRow } from '@/core/order-quick';
import { priceText } from '@/core/portal-orders';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { matchesText } from '@shared/search';
import { usesShore } from '@shared/shore';
import { isSized, sizeWord } from '@shared/sizes';
import { useProfile } from '@/core/auth';
import { recentFirst, type RecentProduct } from '@shared/recent-products';
import { useT } from '@/core/i18n';
import { localeOf, unitIn } from '@/core/i18n-core';

// Katalog ve sepet: ürün seç → renk + beden adetleri → sepete ekle → siparişi gönder.
// Web portalındaki gibi sepet tek bir paket sipariş olarak gönderilir.
export type CatalogProps = {
  /** Katalog adresi: portalda ürün dizisi, firma ağında { sellerName, products } döner */
  catalogUrl: string;
  /** Siparişin gönderileceği adres */
  orderUrl: string;
  /** Firmanın kendi kataloğu (personel siparişi): shore firma tipine göre sorulur; diğer kataloglarda sunucu bildirir */
  ownCatalog?: boolean;
  title?: string;
  /** Gönderilen siparişten sonra yenilenecek liste (React Query anahtarı) */
  ordersKey: string;
  /** Sipariş gönderilince açılacak detay */
  detailHref: (orderId: string) => string;
  /** Gövdeye eklenecek alanlar (personel siparişinde müşteri: { customerId }) */
  extraBody?: Record<string, unknown>;
  /** Gönderilince gösterilecek başlık (varsayılan: "Siparişiniz alındı") */
  sentTitle?: string;
  /** Firma ağı: alıcının tabanları ve hammadde eşleştirme ("Tabanlarım" görünümü) */
  solesUrl?: string;
  mapUrl?: string;
  /** Sipariş kaydedilince (ör. numuneyi siparişe bağlamak için); hata siparişi geri almaz */
  onCreated?: (orderId: string) => Promise<unknown>;
  /** G-27 A-3: müşterinin son siparişi (firma: /api/orders?customerId=…&limit=1); "Aynısını getir" */
  lastOrderUrl?: string;
  /** G-27 A-7: yarım sepet bu anahtarla saklanır (ör. müşteri başına); yoksa çıkarken sepet boşaltma onayı */
  draftKey?: string;
  /** Müşterinin son aldığı ürünler (firma siparişi): listede öne alınır; portalda verilmez */
  recentUrl?: string;
  /** Listenin üstünde gösterilecek uyarı (ör. risk limiti) */
  notice?: React.ReactNode;
};

type LastOrder = { id: string; customerId?: string | null; createdAt: string; totalQuantity: number; unit?: string | null; productId?: string | null; color?: string | null; sizeDistribution?: Record<string, unknown> | null; orderItems?: unknown };

// Katalog ve sepet: portal müşterisi ve bağlı SoleCost tedarikçisine sipariş veren firma ortak kullanır
export function OrderCatalog({ catalogUrl, orderUrl, ownCatalog, title: titleProp, ordersKey, detailHref, extraBody, sentTitle: sentProp, solesUrl, mapUrl, onCreated, lastOrderUrl, draftKey, recentUrl, notice }: CatalogProps) {
  const t = useT();
  const title = titleProp ?? t('Katalog');
  const sentTitle = sentProp ?? t('Siparişiniz alındı');
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const q = useApi<CatalogProduct[] | { products: CatalogProduct[] }>(catalogUrl);
  const profile = useProfile();
  const products: CatalogProduct[] = useMemo(() => {
    const list = Array.isArray(q.data) ? q.data : q.data?.products ?? [];
    return ownCatalog ? list.map(p => ({ ...p, shore: usesShore(p.unit, profile.type) })) : list;
  }, [q.data, ownCatalog, profile.type]);
  // Katalogda en az bir fotoğraf varsa satırlarda görsel sütunu gösterilir (hiç yoksa liste eskisi gibi sade)
  const hasImages = products.some(p => p.imageUpdatedAt);
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search.trim());
  const [active, setActive] = useState<CatalogProduct | null>(null);
  const [cart, setCart] = useState<CartRow[]>([]);
  const [checkout, setCheckout] = useState(false);
  // Sepetin termini ve notu (taslakla birlikte saklanır)
  const [date, setDate] = useState('');
  const [notes, setNotes] = useState('');
  // A-7: açılışta yarım kalan taslak varsa sorulur
  const [draft, setDraft] = useState(() => (draftKey ? loadDraft(draftKey) : null));
  const sent = useRef(false);
  useEffect(() => {
    if (draftKey && !sent.current && !draft) saveDraft(draftKey, { items: cart, date, notes });
  }, [draftKey, cart, date, notes, draft]);
  // A-3: müşterinin son siparişi
  const last = useApi<LastOrder[]>(lastOrderUrl ?? null, undefined, { retry: false });
  // Müşteri adı gizli kullanıcıda sunucu müşteri süzgecini uygulamaz: yalnız aynı müşterinin siparişi gösterilir
  const lastOrder = Array.isArray(last.data) && last.data[0] && (!extraBody?.customerId || last.data[0].customerId === extraBody.customerId) ? last.data[0] : undefined;
  const copyLast = () => {
    if (!lastOrder) return;
    const r = cartFromOrder(lastOrder, products);
    if (!r.items.length) return notify(t('Getirilemedi'), t('Son siparişteki ürünler katalogda yok.'), 'error');
    if (cartUnitOf(cart) && cartUnitOf(cart) !== r.items[0].unit) return notify(t('Getirilemedi'), t('Sepette {u} birimli ürün var; önce sepeti gönderin ya da boşaltın.', { u: unitIn(t.lang, cartUnitOf(cart)) }), 'error');
    setCart(cs => [...cs, ...r.items]);
    setCheckout(true);
    if (r.skipped) notify(t('Bazı kalemler gelmedi'), t('{n} kalemin ürünü katalogda yok ya da birimi farklı.', { n: r.skipped }));
  };
  const recentQ = useApi<RecentProduct[]>(recentUrl ?? null, undefined, { retry: false });
  const recent = useMemo(() => (Array.isArray(recentQ.data) ? recentQ.data : []), [recentQ.data]);
  const recentMap = useMemo(() => new Map(recent.map(r => [r.productId, r])), [recent]);
  const [mode, setMode] = useState<'products' | 'soles'>('products');
  // Liste başlığı: web'de arama alanı; firma ağında "Ürünler | Tabanlarım" seçici
  const listHeader = (
    <View style={{ padding: 16, paddingBottom: 8, gap: 12 }}>
      {Platform.OS === 'web' ? (
        <Field label={t('Ara')} value={search} onChangeText={setSearch} placeholder={profile.productOptions ? t('Ürün kodu veya adı') : t('Model kodu veya adı')} testID="catalog-search" />
      ) : null}
      {notice}
      {recent.length && !term && mode === 'products' ? (
        <T variant="small" style={{ fontWeight: '600' }} testID="catalog-recent-head">{t('Son aldıkları üstte')}</T>
      ) : null}
      {solesUrl && mapUrl ? (
        <Segmented value={mode} onChange={setMode} options={[{ value: 'products', label: t('Ürünler') }, { value: 'soles', label: profile.terms.mine }]} />
      ) : null}
      {draft ? (
        <View style={[styles.note, { borderColor: c.warning, backgroundColor: c.card }]} testID="order-draft">
          <T style={{ fontWeight: '600' }}>{t('Yarım kalan sipariş var')}</T>
          <T variant="small">{t('{n} kalem', { n: draft.items.length })} · {t.qty(draft.items.reduce((a, i) => a + i.totalQuantity, 0), draft.items[0]?.unit)} · {formatDate(new Date(draft.at).toISOString())}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title={t('Devam et')} icon="check" style={{ flex: 1 }} testID="order-draft-resume"
              onPress={() => { setCart(draft.items); setDate(draft.date); setNotes(draft.notes); setDraft(null); setCheckout(true); }} />
            <Button title={t('Sil')} icon="trash" variant="secondary" style={{ flex: 1 }} testID="order-draft-discard"
              onPress={() => { if (draftKey) clearDraft(draftKey); setDraft(null); }} />
          </View>
        </View>
      ) : null}
      {lastOrder && !draft ? (
        <View style={[styles.note, { borderColor: c.border, backgroundColor: c.card }]} testID="order-last">
          <T variant="small">{t('Son siparişi ({d})', { d: formatDate(lastOrder.createdAt) })}</T>
          <T style={{ fontWeight: '600' }} numberOfLines={2}>{lastOrderText(lastOrder, products)}</T>
          <Button title={t('Aynısını getir')} icon="plus" variant="secondary" onPress={copyLast} testID="order-copy-last" />
        </View>
      ) : null}
    </View>
  );

  const rows = useMemo(
    () => recentFirst(products.filter(p => !term || matchesText(`${p.code ?? ''} ${p.name} ${p.description ?? ''}`, term)), recent, p => p.id),
    [products, term, recent],
  );
  const total = cart.reduce((s, i) => s + i.totalQuantity, 0);
  const cartUnit = cartUnitOf(cart);

  // Gönderilmemiş sepetle geri çıkılırsa onay iste (taslak saklanıyorsa yalnız bilgi verilir)
  const navigation = useNavigation();
  // "Çık" onaylanınca koruma kalkar; geri dönüş pencere kapandıktan sonra yapılır
  // (iOS kapanmakta olan pencerenin altındaki ekranı geri almayı sessizce yok sayar)
  const [leaving, setLeaving] = useState(false);
  usePreventRemove(cart.length > 0 && !leaving, ({ data, repeat }) => {
    // repeat() korumayı kaldırıp aynı hareketi bir kez yapar. Koruma açıkken navigation.dispatch yeniden
    // engellenir ve bu kod sonsuz döngüye girer (ekrandan çıkılamıyordu).
    if (sent.current || draftKey) {
      setLeaving(true);
      repeat();
      if (!sent.current) notify(t('Taslak saklandı'), t('Bu müşteriye yeni siparişte kaldığınız yerden devam edersiniz.'), 'success');
      return;
    }
    void confirm(t('Sepet boşaltılsın mı?'), t('Gönderilmemiş sepetteki ürünler silinecek.'), t('Çık'), true)
      .then(ok => {
        if (!ok) return;
        setLeaving(true);
        afterDialog(() => navigation.dispatch(data.action));
      });
  });

  return (
    <>
      <Stack.Screen
        options={{
          title,
          headerSearchBarOptions: { placeholder: profile.productOptions ? t('Ürün ara') : t('Model ara'), onChangeText: e => setSearch(e.nativeEvent.text), hideWhenScrolling: false, placement: 'stacked' },
        }}
      />
      <View style={{ flex: 1, backgroundColor: c.background }}>
        {solesUrl && mapUrl && mode === 'soles' ? (
          <SolesView solesUrl={solesUrl} mapUrl={mapUrl} products={products} search={term} header={listHeader}
            bottomPad={cart.length ? 120 : 24} onAdd={setActive} />
        ) : (
        <FlatList
          keyboardDismissMode="on-drag"
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          data={q.isLoading || q.error ? [] : rows}
          keyExtractor={p => p.id}
          contentContainerStyle={{ paddingBottom: cart.length ? 120 : 24 }}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={
            q.isLoading ? <Loading /> : q.error
              ? <ErrorState message={(q.error as Error).message} onRetry={() => { void q.refetch(); }} />
              : <Empty message={term ? t('Aramaya uyan model yok.') : t('Katalogda henüz ürün yok. Firmanızla iletişime geçin.')} />
          }
          renderItem={({ item }) => {
            const inCart = cart.filter(i => i.productId === item.id).reduce((s, i) => s + i.totalQuantity, 0);
            return (
              <View style={{ backgroundColor: c.card, flexDirection: 'row', alignItems: 'center' }}>
                {hasImages ? (
                  <View style={{ paddingLeft: 16 }}>
                    <ProductThumb productId={item.id} imageUpdatedAt={item.imageUpdatedAt} base={catalogUrl} size={52} />
                  </View>
                ) : null}
                <View style={{ flex: 1, minWidth: 0 }}>
                <ListRow
                  testID={`catalog-${item.id}`}
                  title={item.code ? `${item.code} · ${item.name}` : item.name}
                  subtitle={item.purchased
                    ? t('Daha önce aldınız · {d}', { d: formatDate(item.purchased.lastAt) }) + (item.purchased.count > 1 ? t(' · {n} kez', { n: item.purchased.count }) : '')
                    : recentMap.has(item.id)
                    ? t('Son aldı · {d}', { d: formatDate(recentMap.get(item.id)!.lastDate) }) + (recentMap.get(item.id)!.count > 1 ? t(' · {n} kez', { n: recentMap.get(item.id)!.count }) : '')
                    : item.description || (isSized(item) ? t('Beden {a}–{b}', { a: sizesOf(item)[0], b: sizesOf(item).at(-1) ?? '' }) : t('Birim: {u}', { u: unitIn(t.lang, item.unit) }))}
                  right={inCart ? t.qty(inCart, item.unit) : item.price ? priceText(item.price, localeOf(t.lang)) : undefined}
                  rightSub={inCart ? t('sepette') : item.price ? unitIn(t.lang, item.unit, 1) : undefined}
                  rightColor={inCart ? c.primary : undefined}
                  onPress={() => setActive(item)}
                />
                </View>
              </View>
            );
          }}
        />
        )}

        {cart.length ? (
          <View style={[styles.cartBar, { backgroundColor: c.card, borderTopColor: c.border, paddingBottom: insets.bottom + 12 }]}>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '700' }} testID="cart-summary">{t('{n} kalem', { n: cart.length })} · {t.qty(total, cartUnit)}</T>
              <T variant="small">{t('Sepeti gözden geçirip gönderin')}</T>
            </View>
            <Button title={t('Sepet')} icon="cart" onPress={() => setCheckout(true)} testID="cart-open" />
          </View>
        ) : null}
      </View>

      {active ? (
        <AddToCart
          key={active.id}
          product={active}
          onClose={() => setActive(null)}
          cartUnit={cartUnit}
          onAdd={item => { setCart(cs => [...cs, { ...item, key: cartKey() }]); setActive(null); }}
        />
      ) : null}

      {checkout ? (
        <Checkout
          orderUrl={orderUrl}
          extraBody={extraBody}
          items={cart}
          date={date} onDate={setDate} notes={notes} onNotes={setNotes}
          onRemove={key => setCart(cs => { const next = cs.filter(i => i.key !== key); if (!next.length) setCheckout(false); return next; })}
          onClose={() => setCheckout(false)}
          onSent={async order => {
            sent.current = true;
            if (draftKey) clearDraft(draftKey);
            setCheckout(false);
            setCart([]);
            if (onCreated) await onCreated(order.id).catch(() => undefined);
            await qc.invalidateQueries({ queryKey: [ordersKey] });
            // Son sipariş kutusu bir sonraki yeni siparişte bu siparişi göstersin
            if (lastOrderUrl) await qc.invalidateQueries({ queryKey: [lastOrderUrl] });
            router.replace(detailHref(order.id) as any);
            notify(sentTitle, `${order.orderNo} · ${t.qty(total, cartUnit)}`);
          }}
        />
      ) : null}
    </>
  );
}

function BottomSheet({ title, subtitle, onClose, children, testID }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; testID?: string }) {
  return (
    <KeyboardSheet onClose={onClose} testID={testID}>
      <T variant="heading" numberOfLines={1}>{title}</T>
      {subtitle ? <T variant="small">{subtitle}</T> : null}
      <KeyboardScroll style={{ maxHeight: 520 }} contentContainerStyle={{ gap: Spacing.three }}>
        {children}
      </KeyboardScroll>
    </KeyboardSheet>
  );
}

function AddToCart({ product, cartUnit, onAdd, onClose }: { product: CatalogProduct; cartUnit?: string; onAdd: (i: OrderItem) => void; onClose: () => void }) {
  const t = useT();
  const c = useTheme();
  const sizes = sizesOf(product);
  const unit = orderUnit(product.unit);
  const pair = isPairUnit(unit);
  const sized = isSized(product);
  const shore = shoreOf(product);
  const word = t.lang === 'en' ? 'size' : sizeWord(unit);
  const shown = unitIn(t.lang, unit);
  // S, M, L ya da 38/40 gibi bedenlerde harf klavyesi açılır
  const numeric = sizes.every(s => /^\d+$/.test(s));
  const findSize = (v: string) => sizes.find(s => s.toLocaleUpperCase('tr-TR') === v.trim().toLocaleUpperCase('tr-TR'));
  const [color, setColor] = useState('');
  const [shoreLevel, setShoreLevel] = useState<string>(DEFAULT_SHORE_LEVEL);
  const [shoreValue, setShoreValue] = useState(String(DEFAULT_SHORE_VALUE));
  const [raw, setRaw] = useState<Record<string, string>>({});
  const [qty, setQty] = useState('');
  const [error, setError] = useState('');
  // D-2: "38 ile 41 arası her numaradan 20"
  const [from, setFrom] = useState(sizes[0] ?? '');
  const [to, setTo] = useState(sizes.at(-1) ?? '');
  const [each, setEach] = useState('');
  const sum = sizes.reduce((s, sz) => s + (parseInt(raw[sz] || '0', 10) || 0), 0);
  const fill = () => {
    const n = parseInt(each, 10);
    if (!(n > 0)) return setError(t(pair ? 'Her numaraya kaç {u} yazılacağını girin.' : 'Her bedene kaç {u} yazılacağını girin.', { u: shown }));
    const a = findSize(from), b = findSize(to);
    if (!a || !b) return setError(t(pair ? 'Numara {a}–{b} arasında olmalı.' : 'Beden {a}–{b} arasında olmalı.', { a: sizes[0], b: sizes.at(-1) ?? '' }));
    setRaw(r => fillRange(sizes, r, a, b, n));
    setError('');
  };
  const rangeInput = (value: string, onChange: (v: string) => void, label: string, testID: string, digits = numeric) => (
    <TextInput value={value} onChangeText={v => { onChange((digits ? v.replace(/\D/g, '') : v).slice(0, 10)); setError(''); }} keyboardType={digits ? 'number-pad' : 'default'} autoCapitalize="characters"
      accessibilityLabel={label} testID={testID} placeholderTextColor={c.textMuted}
      style={[styles.rangeInput, { color: c.text, borderColor: c.border, backgroundColor: c.background }]} />
  );

  const add = () => {
    // Sepette tek birim: farklı birimli ürünler ayrı siparişte gönderilir
    if (cartUnit && cartUnit !== unit) return setError(t('Sepette {a} birimli ürün var. {b} birimli ürünü ayrı bir siparişte gönderin.', { a: unitIn(t.lang, cartUnit), b: shown }));
    const r = cartItem(product, color, raw, qty, { level: shoreLevel, value: shoreValue });
    if (typeof r === 'string') return setError(t(r));
    onAdd(r);
  };

  return (
    <BottomSheet title={product.code ? `${product.code} · ${product.name}` : product.name} subtitle={[product.price ? t('{p} / {u} (KDV hariç)', { p: priceText(product.price, localeOf(t.lang)), u: unitIn(t.lang, unit, 1) }) : '', product.description].filter(Boolean).join(' · ') || undefined} onClose={onClose} testID="add-to-cart">
      {!shore ? product.trackStock === false ? null : (
        <PartColorPicker optional={!pair} colors={product.colors ?? []} slots={colorSlots(product)} onChange={v => { setColor(v); setError(''); }} testID="cart-color" />
      ) : (
        // Hammaddede renk yok: shore seviyesi + değeri (varsayılan 65, ±2)
        <View style={{ gap: 8 }} testID="cart-shore">
          <T variant="label">{t('Shore')}</T>
          <Segmented value={shoreLevel} onChange={v => { setShoreLevel(v); setError(''); }} options={SHORE_LEVELS.map(l => ({ value: l, label: t(l) }))} />
          <Field label={t('Shore değeri')} value={shoreValue} onChangeText={v => { setShoreValue(v.replace(/\D/g, '').slice(0, 3)); setError(''); }}
            keyboardType="number-pad" testID="cart-shore-value" />
          <T variant="small">{t(SHORE_NOTE)}</T>
        </View>
      )}
      {sized ? <View style={{ gap: 8 }}>
        <T variant="label">{t('Beden adetleri ({u})', { u: shown })}</T>
        {/* D-2: aralığı tek seferde doldur */}
        <View style={styles.range} testID="size-range">
          {rangeInput(from, setFrom, pair ? t('Başlangıç numarası') : t('İlk beden'), 'size-range-from')}
          <T variant="small">{t('ile')}</T>
          {rangeInput(to, setTo, pair ? t('Bitiş numarası') : t('Son beden'), 'size-range-to')}
          <T variant="small">{t(pair ? 'arası her numaradan' : 'arası her bedenden')}</T>
          {rangeInput(each, setEach, t(pair ? 'Her numaraya {u}' : 'Her bedene {u}', { u: shown }), 'size-range-each', true)}
          <Button title={t('Doldur')} variant="secondary" onPress={fill} testID="size-range-fill" />
          {sum ? <Button title={t('Temizle')} variant="ghost" onPress={() => setRaw({})} testID="size-clear" /> : null}
        </View>
        <View style={styles.sizes}>
          {sizes.map(sz => (
            <View key={sz} style={[styles.size, { borderColor: raw[sz] ? c.primary : c.border, backgroundColor: c.background }]} testID={`size-card-${sz}`}>
              <T variant="small" style={{ textAlign: 'center', fontWeight: '600' }}>{sz}</T>
              {/* D-1: büyük − / + düğmeleri; kutuya elle de yazılır */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 4 }}>
                <Pressable onPress={() => { setRaw(r => bump(r, sz, -1)); setError(''); }} hitSlop={4} accessibilityRole="button" accessibilityLabel={t('{x} azalt', { x: `${sz} ${word}` })}
                  testID={`size-minus-${sz}`} style={[styles.stepBtn, { borderColor: c.border }]}>
                  <T style={{ fontSize: 18, fontWeight: '700' }}>−</T>
                </Pressable>
                <TextInput
                  value={raw[sz] ?? ''}
                  onChangeText={v => { setRaw(r => ({ ...r, [sz]: v.replace(/\D/g, '').slice(0, 6) })); setError(''); }}
                  keyboardType="number-pad"
                  placeholder="0"
                  placeholderTextColor={c.textMuted}
                  accessibilityLabel={t('{x} beden adet', { x: sz })}
                  testID={`size-${sz}`}
                  style={[styles.sizeInput, { color: c.text, flex: 1, width: undefined }]}
                />
                <Pressable onPress={() => { setRaw(r => bump(r, sz, 1)); setError(''); }} hitSlop={4} accessibilityRole="button" accessibilityLabel={t('{x} artır', { x: `${sz} ${word}` })}
                  testID={`size-plus-${sz}`} style={[styles.stepBtn, { borderColor: c.border }]}>
                  <T style={{ fontSize: 18, fontWeight: '700' }}>+</T>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      </View> : (
        <Field
          label={t('Miktar ({u})', { u: shown })}
          value={qty}
          onChangeText={v => { setQty(formatAmountInput(v, unitDecimals(unit))); setError(''); }}
          keyboardType={unitDecimals(unit) ? 'decimal-pad' : 'number-pad'}
          placeholder="0"
          testID="cart-qty"
        />
      )}
      {error ? <T color={c.danger} testID="cart-error">{error}</T> : null}
      <Button title={sized && sum ? t('Sepete ekle · {x}', { x: t.qty(sum, unit) }) : t('Sepete ekle')} icon="plus" onPress={add} testID="cart-add" />
    </BottomSheet>
  );
}

function Checkout({ orderUrl, extraBody, items, date, onDate: setDate, notes, onNotes: setNotes, onRemove, onClose, onSent }: {
  orderUrl: string;
  extraBody?: Record<string, unknown>;
  items: CartRow[]; onRemove: (key: string) => void; onClose: () => void;
  date: string; onDate: (v: string) => void; notes: string; onNotes: (v: string) => void;
  onSent: (o: { id: string; orderNo: string }) => void;
}) {
  const t = useT();
  const c = useTheme();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const total = items.reduce((s, i) => s + i.totalQuantity, 0);

  const send = async () => {
    setError('');
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError(t('Termin tarihi geçersiz.'));
    setSaving(true);
    try {
      const order = await api<{ id: string; orderNo: string }>(orderUrl, { method: 'POST', body: { ...orderBody(items, date, notes), ...extraBody } });
      onSent(order);
    } catch (e: any) {
      setError(e?.message || t('Sipariş gönderilemedi'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet title={t('Sepet')} subtitle={`${t('{n} kalem', { n: items.length })} · ${t.qty(total, items[0]?.unit)}`} onClose={onClose} testID="checkout">
      <View style={[styles.box, { borderColor: c.border }]}>
        {items.map((i, idx) => (
          <View key={i.key} style={[styles.cartRow, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T style={{ fontWeight: '600' }} numberOfLines={1}>{[i.productCode || i.productName, variantText(i)].filter(Boolean).join(' · ')}</T>
              {sizeSummary(i.sizeDistribution) ? <T variant="small" numberOfLines={2}>{sizeSummary(i.sizeDistribution)}</T> : null}
            </View>
            <T style={{ fontWeight: '700' }}>{t.qty(i.totalQuantity, i.unit)}</T>
            <Pressable onPress={() => onRemove(i.key)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('Kalemi sil')} testID={`cart-remove-${idx}`}>
              <T color={c.danger}>{t('Sil')}</T>
            </Pressable>
          </View>
        ))}
      </View>
      <DateField label={t('İstenen termin')} value={date} onChange={setDate} optional placeholder={t('İsteğe bağlı')} minimumDate={new Date()} testID="checkout-date" />
      <Field label={t('Not')} value={notes} onChangeText={setNotes} placeholder={t('İsteğe bağlı')} multiline style={{ minHeight: 60, paddingTop: 12 }} testID="checkout-notes" />
      {error ? <T color={c.danger} testID="checkout-error">{error}</T> : null}
      <Button title={t('Siparişi gönder · {x}', { x: t.qty(total, items[0]?.unit) })} onPress={send} loading={saving} testID="checkout-send" />
    </BottomSheet>
  );
}

/** Sepetin birimi (ilk kalemin) */
const cartUnitOf = (cart: CartRow[]) => cart[0]?.unit;

const styles = StyleSheet.create({
  cartBar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  sizes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  size: { width: 106, borderWidth: 1.5, borderRadius: 10, paddingTop: 6, paddingBottom: 6, gap: 2 },
  sizeInput: { width: '100%', textAlign: 'center', fontSize: 17, fontWeight: '600', paddingVertical: 6 },
  box: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  note: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 6 },
  stepBtn: { width: 30, height: 36, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  range: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  rangeInput: { width: 52, borderWidth: 1, borderRadius: 8, paddingVertical: 6, textAlign: 'center', fontSize: 16 },
  cartRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10 },
});
