// Sevk fişi formu (yeni / düzenle): web app/sevkiyat/dispatch-form.tsx ile aynı akış.
// Müşteri → açık siparişlerin kalan kalemleri (numara numara ya da toplam) → siparişsiz ürün → özet → kaydet.
// Fiyat yetkisi olmayan kullanıcı (nakliyeci) fiyat görmez; fiş taslak kaydedilir, yetkili kişi cariye işler.
import { compareSizes, sizeWordTo } from '@shared/sizes';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';

import { DateField } from '@/components/date-field';
import { KeyboardScroll, KeyboardSheet } from '@/components/keyboard-modal';
import { PartColorPicker } from '@/components/part-color-picker';
import { Picker } from '@/components/picker';
import { Badge, Button, Card, Field, Loading, Screen, Section, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { formatAmountInput } from '@/core/amount';
import { api } from '@/core/api';
import { notify } from '@/core/dialog';
import {
  buildRows, chosenRows, dispatchBody, fmtInput, leftAfter, num, qtySummary, rowTotals, sizeAll, sizesLine, tooMuch, withSizes,
  type OpenLines, type Row, type SavedLine,
} from '@/core/dispatch';
import { fmt, isoDay } from '@/core/format';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { formatQty, unitDecimals } from '@shared/order-units';
import { colorSlots } from '@shared/part-colors';
import { sizeBig, sizeCount } from '@shared/size-entry';

type Product = { id: string; name: string; code: string | null; unit: string; colors?: string[]; parts?: { name: string; sortOrder?: number }[] };
type Existing = {
  id: string; no: string; customerId: string; date: string; carrier: string | null; vehiclePlate: string | null; driverName: string | null;
  driverTckn: string | null; notes: string | null; vatRate: number | null; invoice: { id: string; invoiceNo: string } | null; lines: SavedLine[];
};
type Form = { date: string; carrier: string; vehiclePlate: string; driverName: string; driverTckn: string; notes: string; vatRate: string };
const SOURCE: Record<string, string> = { special: 'müşteri fiyatı', list: 'liste fiyatı', manual: 'elle' };
const sortSizes = (s: Record<string, number>) => Object.keys(s).sort(compareSizes);

export function DispatchForm({ editId, orderId, customerId: initialCustomer }: { editId?: string; orderId?: string; customerId?: string }) {
  const c = useTheme();
  const qc = useQueryClient();
  const [picked, setPicked] = useState(initialCustomer ?? '');
  const [formEdits, setFormEdits] = useState<Partial<Form>>({});
  const [postChoice, setPostChoice] = useState<boolean | null>(null);
  const [picker, setPicker] = useState<'customer' | 'product' | null>(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sending = useRef(false);

  const existing = useApi<Existing>(editId ? `/api/dispatches/${editId}` : null);
  const order = useApi<{ customerId?: string | null }>(orderId && !initialCustomer && !editId ? `/api/orders/${orderId}` : null);
  const customers = useApi<{ id: string; name: string }[]>('/api/customers', { minimal: 'true' });
  const vehicles = useApi<{ plates: string[]; drivers: { name: string; tckn: string }[] }>('/api/dispatches/vehicles', undefined, { retry: false });
  const settings = useApi<{ postByDefault?: boolean }>(editId ? null : '/api/print-settings', undefined, { retry: false });
  const company = useApi<{ vatRate?: number | null }>(editId ? null : '/api/company', undefined, { retry: false });

  // Varsayılanlar (türetilmiş): siparişin müşterisi, firmanın KDV oranı, "cariye işle" ayarı; düzenlemede fişin bilgileri
  const ex = existing.data;
  const customerId = ex?.customerId ?? (picked || order.data?.customerId || '');
  const setCustomerId = setPicked;
  const baseForm: Form = ex
    ? {
      date: new Date(ex.date).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }), carrier: ex.carrier ?? '', vehiclePlate: ex.vehiclePlate ?? '',
      driverName: ex.driverName ?? '', driverTckn: ex.driverTckn ?? '', notes: ex.notes ?? '', vatRate: String(ex.vatRate ?? 0),
    }
    : { date: isoDay(), carrier: '', vehiclePlate: '', driverName: '', driverTckn: '', notes: '', vatRate: String(company.data?.vatRate ?? 0) };
  const form: Form = { ...baseForm, ...formEdits };
  const setForm = (f: (x: Form) => Form) => setFormEdits(e => ({ ...e, ...f({ ...baseForm, ...e }) }));
  const post = postChoice ?? (ex ? !!ex.invoice : settings.data?.postByDefault ?? true);
  const setPost = setPostChoice;

  // Müşterinin açık sipariş kalemleri (düzenlemede fişin kendi sevkiyatı kalandan düşülmez); satırlar kullanıcı değiştirene kadar veriden türetilir
  const editing = !!(editId && ex && ex.customerId === customerId);
  const open = useApi<OpenLines>(customerId && (!editId || ex) ? '/api/dispatches/open-lines' : null,
    { customerId, excludeDispatchId: editing ? editId : undefined }, { staleTime: Infinity, refetchOnWindowFocus: false });
  const loaded = customerId ? open.data ?? null : null;
  const loading = open.isLoading && !!customerId;
  const baseRows = useMemo(
    () => (loaded ? buildRows(loaded, { only: editId ? null : orderId, saved: editing ? ex?.lines ?? [] : null }) : []),
    [loaded, editId, orderId, editing, ex],
  );
  const [edited, setEdited] = useState<{ cid: string; rows: Row[] } | null>(null);
  const rows = edited && edited.cid === customerId ? edited.rows : baseRows;
  const setRows = (f: (rs: Row[]) => Row[]) => setEdited(prev => ({ cid: customerId, rows: f(prev && prev.cid === customerId ? prev.rows : baseRows) }));
  const products = useApi<Product[]>(picker === 'product' || rows.some(r => r.productId) ? '/api/products' : null);

  const canPrice = !!loaded?.canPrice;
  const currency = loaded?.customer.currency ?? 'TRY';
  const set = (key: string, patch: Partial<Row>) => setRows(rs => rs.map(r => (r.key === key ? { ...r, ...patch } : r)));
  const chosen = chosenRows(rows);
  const totals = useMemo(() => rowTotals(rows, num(form.vatRate)), [rows, form.vatRate]);
  const left = leftAfter(rows);
  const customerName = loaded?.customer.name ?? customers.data?.find(x => x.id === customerId)?.name;
  const groups = Array.from(new Set(rows.map(r => r.orderNo ?? '')));
  // B-8: siparişten gelindiyse aynı müşterinin diğer açık siparişleri tek dokunuşla eklenir
  const others = orderId && !editId ? Array.from(new Set(rows.filter(r => r.orderId && r.orderId !== orderId && !r.on).map(r => r.orderNo ?? ''))) : [];
  const addOrders = (nos: string[]) => setRows(rs => rs.map(r => (r.orderNo && nos.includes(r.orderNo) ? { ...r, on: true } : r)));
  const product = (id: string | null) => (id ? products.data?.find(p => p.id === id) : undefined);

  const addProduct = async (id: string) => {
    const p = product(id);
    if (!p) return;
    let price = null as OpenLines['prices'][string];
    if (canPrice && customerId) {
      const d = await api<OpenLines>('/api/dispatches/open-lines', { query: { customerId, productIds: p.id } }).catch(() => null);
      price = d?.prices?.[p.id] ?? null;
    }
    setRows(rs => [...rs, {
      key: `p:${p.id}:${Date.now()}`, on: true, productId: p.id, code: p.code ?? '', name: p.name, unit: p.unit || 'çift',
      qty: '', price: price ? fmtInput(price.unitPrice) : '', source: price?.source ?? null, converted: price?.converted, color: '',
    }]);
  };

  const review = () => {
    setError('');
    if (!customerId) return setError('Müşteri seçin.');
    if (!chosen.length) {
      return setError(rows.some(r => r.on && r.sizes) ? `Gönderdiğiniz ${sizeWordTo(rows.find(r => r.on && r.sizes)?.unit)} adet yazın ya da "Kalanın hepsi" düğmesine basın.` : 'Sevk edilecek en az bir kalem seçin ve miktar girin.');
    }
    setAsk(true);
  };
  const send = async () => {
    if (sending.current) return;
    sending.current = true; setBusy(true);
    try {
      const body = dispatchBody({ customerId, rows, canPrice, post, form });
      const d = await api<{ id: string; no: string; postError?: string | null }>(editId ? `/api/dispatches/${editId}` : '/api/dispatches', { method: editId ? 'PUT' : 'POST', body });
      await qc.invalidateQueries();
      setAsk(false);
      const warn = d.postError ? `Fiş kaydedildi ama cariye işlenemedi: ${d.postError}` : '';
      if (editId) { router.back(); notify('Sevk fişi güncellendi', warn || d.no, warn ? 'info' : 'success'); return; }
      router.replace({ pathname: '/sevkiyat/[id]', params: { id: d.id, yeni: '1' } });
      notify('Sevk fişi kaydedildi', warn || d.no, warn ? 'info' : 'success');
    } catch (e: any) {
      setError(e?.message || 'Sevk fişi kaydedilemedi'); setAsk(false);
    } finally { setBusy(false); sending.current = false; }
  };

  if (editId && existing.isLoading) return <Loading />;

  return (
    <>
      <Screen>
        {editId && existing.data?.invoice ? (
          <Card><T color={c.warning} style={{ fontWeight: '600' }}>Bu fiş {existing.data.invoice.invoiceNo} ile cariye işlendi.</T>
            <T variant="small">Kaydettiğinizde satış fişe göre yeniden oluşturulur (stok ve cari bakiye güncellenir).</T></Card>
        ) : null}

        <Section title="Müşteri ve araç">
          <Card onPress={editId ? undefined : () => setPicker('customer')} testID="sv-customer">
            <T variant="small">Müşteri</T>
            <T style={{ fontWeight: '600' }} color={customerName ? c.text : c.primary}>{customerName ?? 'Müşteri seçin'}</T>
          </Card>
          <DateField label="Sevk tarihi" value={form.date} onChange={v => setForm(f => ({ ...f, date: v }))} testID="sv-date" />
          <Field label="Taşıyıcı / nakliyeci" value={form.carrier} onChangeText={v => setForm(f => ({ ...f, carrier: v }))} placeholder="ör. kendi aracımız" testID="sv-carrier" />
          <Field label="Araç plakası" value={form.vehiclePlate} autoCapitalize="characters" placeholder="34 ABC 123" testID="sv-plate"
            onChangeText={v => setForm(f => ({ ...f, vehiclePlate: v.toLocaleUpperCase('tr') }))} />
          <Chips items={(vehicles.data?.plates ?? []).filter(p => p !== form.vehiclePlate)} onPick={p => setForm(f => ({ ...f, vehiclePlate: p }))} testID="sv-plate-chip" />
          <Field label="Şoför" value={form.driverName} testID="sv-driver"
            onChangeText={v => setForm(f => ({ ...f, driverName: v, driverTckn: vehicles.data?.drivers.find(d => d.name === v)?.tckn ?? (f.driverName === v ? f.driverTckn : '') }))} />
          <Chips items={(vehicles.data?.drivers ?? []).map(d => d.name).filter(n => n !== form.driverName)} testID="sv-driver-chip"
            onPick={n => setForm(f => ({ ...f, driverName: n, driverTckn: vehicles.data?.drivers.find(d => d.name === n)?.tckn ?? '' }))} />
          <Field label="Şoför TCKN (e-İrsaliye için)" value={form.driverTckn} keyboardType="number-pad" maxLength={11} testID="sv-driver-tckn"
            onChangeText={v => setForm(f => ({ ...f, driverTckn: v.replace(/\D/g, '') }))} />
        </Section>

        {customerId ? (
          <Section title="Sevk edilecek kalemler">
            {others.length ? (
              <Card style={{ gap: 8 }} testID="sv-others">
                <T>Bu müşterinin {others.length} açık siparişi daha var ({others.join(', ')}). Aynı araçla gidiyorsa bu fişe ekleyin.</T>
                <Button title={others.length > 1 ? 'Hepsini bu fişe ekle' : 'Bu fişe ekle'} variant="secondary" onPress={() => addOrders(others)} testID="sv-add-others" />
              </Card>
            ) : null}
            {loading ? <Loading /> : !rows.length ? (
              <T variant="small">Bu müşterinin açık siparişi yok. Aşağıdan ürün ekleyerek siparişsiz sevk edebilirsiniz.</T>
            ) : groups.map(g => (
              <View key={g || 'free'} style={{ gap: Spacing.two }}>
                <View style={styles.between}>
                  <T variant="label">{g ? `Sipariş ${g}` : 'Siparişsiz kalemler'}</T>
                  {g && rows.find(r => r.orderNo === g)?.status === 'READY_FOR_SHIPMENT' ? <Badge label="Sevke hazır" tone="success" /> : null}
                </View>
                {rows.filter(r => (r.orderNo ?? '') === g).map(r => (
                  <LineCard key={r.key} r={r} canPrice={canPrice} currency={currency} product={product(r.productId)}
                    onChange={p => set(r.key, p)} onRemove={r.orderId ? undefined : () => setRows(rs => rs.filter(x => x.key !== r.key))} />
                ))}
              </View>
            ))}
            <Button title="Siparişte olmayan ürün ekle" icon="plus" variant="secondary" onPress={() => setPicker('product')} testID="sv-add-product" />
          </Section>
        ) : null}

        {customerId ? (
          <Section title="Fiş">
            <Field label="Not" value={form.notes} onChangeText={v => setForm(f => ({ ...f, notes: v }))} testID="sv-notes" />
            {canPrice ? <Field label="KDV oranı (%)" value={form.vatRate} keyboardType="decimal-pad" onChangeText={v => setForm(f => ({ ...f, vatRate: v.replace(/[^\d,.]/g, '') }))} testID="sv-vat" /> : null}
            <Card style={{ gap: 6 }} testID="sv-bar">
              <T style={{ fontWeight: '700' }}>{chosen.length} kalem{chosen.length ? ` · ${qtySummary(rows)}` : ''}</T>
              {canPrice ? <T>Genel toplam <T style={{ fontWeight: '700' }}>{fmt(totals.total)} {currency}</T> (KDV {fmt(totals.vat)})</T> : null}
              <View style={styles.between}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T style={{ fontWeight: '600' }}>Cari hesaba işle</T>
                  {!canPrice ? <T variant="small">Fiyat yetkiniz yok: fiş taslak kaydedilir, yöneticiniz cariye işler.</T> : null}
                </View>
                <Switch value={post && canPrice} disabled={!canPrice} onValueChange={setPost} trackColor={{ true: c.primary }} testID="sv-post" />
              </View>
              {canPrice && !post ? <T variant="small" color={c.warning} style={{ fontWeight: '600' }} testID="sv-nopost">Bu fiş cariye işlenmeyecek; müşterinin borcuna eklenmez.</T> : null}
              {canPrice && post && totals.missingPrice ? <T variant="small" color={c.danger}>Fiyatı boş kalem var: girin ya da fiş &quot;Fiyat bekliyor&quot; olarak cariye işlenmeden kaydedilir.</T> : null}
            </Card>
          </Section>
        ) : null}

        {tooMuch(rows) ? <T color={c.danger} testID="sv-too-much">Bir {sizeWordTo(rows.find(r => r.on && r.sizes)?.unit)} kalanın çok üstünde adet yazdınız. Fazla gönderiyorsanız sorun yok; yanlışlıksa düzeltin.</T> : null}
        {error || open.error ? <T color={c.danger} testID="sv-error">{error || (open.error as Error).message || 'Açık siparişler yüklenemedi'}</T> : null}
        {customerId ? <Button title={editId ? 'Değişiklikleri kaydet' : 'Kaydet'} icon="truck" onPress={review} loading={busy} testID="sv-save" /> : null}
      </Screen>

      <Picker visible={picker === 'customer'} title="Müşteri" loading={customers.isLoading} onClose={() => setPicker(null)}
        items={(customers.data ?? []).map(x => ({ id: x.id, title: x.name }))}
        onPick={id => { setCustomerId(id); setPicker(null); }} />
      <Picker visible={picker === 'product'} title="Ürün" loading={products.isLoading} onClose={() => setPicker(null)}
        items={(products.data ?? []).map(x => ({ id: x.id, title: x.name, subtitle: x.code ?? undefined, right: x.unit, search: `${x.code ?? ''} ${x.name}` }))}
        onPick={id => { setPicker(null); void addProduct(id); }} />

      {ask ? (
        // G-27 B-4: kaydetmeden önce sade özet
        <KeyboardSheet onClose={() => (busy ? undefined : setAsk(false))} testID="ship-confirm">
          <T variant="heading">{editId ? 'Kaydedilsin mi?' : 'Gönderilsin mi?'}</T>
          <KeyboardScroll style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 8 }}>
            <T><T style={{ fontWeight: '700' }}>{customerName}</T> müşterisine gönderiliyor:</T>
            {chosen.map(r => (
              <View key={r.key} style={{ gap: 2 }}>
                <T style={{ fontWeight: '600' }}>{[r.code, r.name].filter(Boolean).join(' · ')}{r.color ? ` · ${r.color}` : ''} — {formatQty(num(r.qty), r.unit)}</T>
                {r.sizes ? <T variant="small">{sizesLine(Object.fromEntries(Object.keys(r.sizes).map(k => [k, sizeCount(r.sizeQty?.[k])])))}</T> : null}
              </View>
            ))}
            <T style={{ fontWeight: '700' }} testID="ship-confirm-total">Toplam {qtySummary(rows)}</T>
            {canPrice ? <T>{fmt(totals.total)} {currency}{totals.missingPrice ? ' (fiyatı eksik kalem var)' : ''}</T> : null}
            {canPrice ? <T color={post ? c.success : c.warning} style={{ fontWeight: '600' }}>{post ? 'Cariye işlenecek.' : 'Cariye işlenmeyecek.'}</T> : null}
            {left ? <T variant="small">Bu fişten sonra siparişte kalan: {formatQty(left.qty, left.unit)}</T> : null}
          </KeyboardScroll>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Geri" variant="secondary" onPress={() => setAsk(false)} disabled={busy} style={{ flex: 1 }} testID="ship-confirm-back" />
            <Button title={editId ? 'Evet, kaydet' : 'Evet, gönder'} onPress={() => { void send(); }} loading={busy} style={{ flex: 2 }} testID="ship-confirm-yes" />
          </View>
        </KeyboardSheet>
      ) : null}
    </>
  );
}

function Chips({ items, onPick, testID }: { items: string[]; onPick: (v: string) => void; testID: string }) {
  const c = useTheme();
  if (!items.length) return null;
  return (
    <View style={styles.chips}>
      {items.slice(0, 8).map(v => (
        <Pressable key={v} onPress={() => onPick(v)} accessibilityRole="button" testID={testID}
          style={[styles.chip, { borderColor: c.border, backgroundColor: c.card }]}>
          <T variant="small" color={c.primary}>{v}</T>
        </Pressable>
      ))}
    </View>
  );
}

/** Tek kalem: seçim, numara kutuları (Kalanın hepsi / Temizle) ya da toplam miktar, renk, fiyat */
function LineCard({ r, canPrice, currency, product, onChange, onRemove }: {
  r: Row; canPrice: boolean; currency: string; product?: Product; onChange: (p: Partial<Row>) => void; onRemove?: () => void;
}) {
  const c = useTheme();
  const qn = num(r.qty);
  const amount = canPrice && r.price.trim() && qn > 0 ? qn * num(r.price) : null;
  return (
    <Card style={{ gap: 10, opacity: r.on ? 1 : 0.6 }} testID="sv-row">
      <View style={styles.between}>
        <Pressable onPress={() => onChange({ on: !r.on })} accessibilityRole="checkbox" accessibilityState={{ checked: r.on }} style={{ flex: 1, gap: 2 }} testID="sv-row-toggle">
          <T style={{ fontWeight: '600' }} numberOfLines={2}>{r.on ? '☑' : '☐'} {[r.code, r.name].filter(Boolean).join(' · ')}</T>
          {r.remaining != null ? <T variant="small">Kalan {formatQty(r.remaining, r.unit)}</T> : null}
          {r.invoiced ? <T variant="small" color={c.warning}>Bu sipariş zaten satışa çevrildi; cariye tekrar işlenmez</T> : null}
        </Pressable>
        {onRemove ? <Button title="Kaldır" icon="trash" variant="ghost" onPress={onRemove} /> : null}
      </View>

      {r.sizes ? (
        <View style={{ gap: 8 }} testID="sv-sizes">
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Kalanın hepsi" variant="secondary" onPress={() => onChange(withSizes(r, sizeAll(r.sizes!)))} style={{ flex: 1 }} testID="sv-size-all" />
            <Button title="Temizle" variant="ghost" onPress={() => onChange(withSizes(r, {}))} style={{ flex: 1 }} testID="sv-size-clear" />
          </View>
          <View style={styles.sizes}>
            {sortSizes(r.sizes).map(k => {
              const v = r.sizeQty?.[k] ?? '';
              const big = sizeBig(r.sizes![k], sizeCount(v));
              return (
                <View key={k} style={{ alignItems: 'center', width: 58 }}>
                  <T variant="small" style={{ fontWeight: '600' }}>{k}</T>
                  <TextInput value={v} keyboardType="number-pad" placeholder="0" placeholderTextColor={c.textMuted} testID={`sv-size-${k}`}
                    onChangeText={t => onChange(withSizes(r, { ...(r.sizeQty ?? {}), [k]: t.replace(/\D/g, '') }))}
                    style={[styles.sizeInput, { color: c.text, borderColor: big ? c.danger : c.border, backgroundColor: c.card }]} />
                  <T variant="small" color={c.textMuted}>kalan {r.sizes![k]}</T>
                </View>
              );
            })}
          </View>
          <T variant="small" testID="sv-qty-total">Toplam {formatQty(qn, r.unit)}</T>
        </View>
      ) : (
        <Field label={`Sevk miktarı (${r.unit})`} value={r.qty} keyboardType={unitDecimals(r.unit) ? 'decimal-pad' : 'number-pad'} testID="sv-qty"
          onChangeText={v => onChange({ qty: formatAmountInput(v, unitDecimals(r.unit)), on: true })} />
      )}

      {product ? (
        <PartColorPicker key={product.id} colors={product.colors ?? []} slots={colorSlots(product)} initial={r.color ?? ''} onChange={v => onChange({ color: v })} testID="sv-color" />
      ) : r.color ? <T variant="small">Renk: {r.color}</T> : null}

      {canPrice ? (
        <View style={{ gap: 2 }}>
          <Field label={`Birim fiyat (${currency})`} value={r.price} keyboardType="decimal-pad" placeholder="Fiyat girin" testID="sv-price"
            error={!r.price.trim() && r.on && !r.invoiced ? 'Fiyat bekliyor' : undefined}
            onChangeText={v => onChange({ price: formatAmountInput(v), source: 'manual' })} />
          {r.source ? <T variant="small" color={c.textMuted}>{SOURCE[r.source] ?? r.source}{r.converted ? ' · kurla çevrildi' : ''}</T> : null}
          {amount != null ? <T variant="small">Tutar {fmt(amount)} {currency}</T> : null}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: -4 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  sizes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sizeInput: { width: 56, borderWidth: 1, borderRadius: 8, paddingVertical: 8, textAlign: 'center', fontSize: 16, fontVariant: ['tabular-nums'] },
});
