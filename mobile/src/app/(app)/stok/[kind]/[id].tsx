import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { ProductImageField, ProductThumb } from '@/components/product-image';
import { ProductionSection, SizeStockCard } from '@/components/product-stock';
import { StockAdjustModal } from '@/components/stock-adjust';
import { Button, Card, ErrorState, Field, ListRow, Loading, Screen, Section, T } from '@/components/ui';
import { api } from '@/core/api';
import { MAIN_ID, type DepotQty } from '@/core/depots';
import { isPairUnit } from '@/core/portal';
import { materialUnit } from '@shared/material-units';
import { productSizes } from '@shared/order-entry';
import { isSized } from '@shared/sizes';
import { splitColors } from '@shared/product-colors';
import { useCanSee, useCanWrite, useProfile } from '@/core/auth';
import { notify } from '@/core/dialog';
import { uploadProductImage } from '@/core/product-image';
import { setPortalVisibility } from '@/core/portal-visibility';
import { formatDate } from '@/core/format';
import { useApi } from '@/core/query';
import { KIND_PATH, MOVE_LABEL, formatQty, type AdjustMode, type StockKind } from '@/core/stock';
import { useTheme } from '@/hooks/use-theme';

type Entry = {
  id: string; date: string; type: string; party: string; invoiceNo: string | null;
  qty?: number; kgAmount?: number; notes?: string | null; product?: string | null; depot?: string;
};
type Ekstre = {
  product?: { id: string; name: string; stock: number; unit: string; imageUpdatedAt?: string | null; portalVisible?: boolean; colors?: string[]; trackStock?: boolean; sizes?: string[]; sized?: boolean | null };
  material?: { id: string; name: string; stock: number; category?: string | null; unit?: string | null };
  entries: Entry[];
  /** Depolara göre dağılım; ek depo yoksa boş */
  depots?: DepotQty[];
};

const MAX_ROWS = 50;

// Stok detayı: mevcut miktar, elle düzeltme ve hareket geçmişi (web'deki stok ekstresi)
export default function StockDetail() {
  const c = useTheme();
  const canWrite = useCanWrite();
  const profile = useProfile();
  const canCost = useCanSee('products') && profile.recipe;
  const { kind: k, id } = useLocalSearchParams<{ kind: StockKind; id: string }>();
  const kind: StockKind = k === 'material' ? 'material' : 'product';
  const q = useApi<Ekstre>(`/api/${KIND_PATH[kind]}/${id}/ekstre`, { depo: 1 });
  const [adjust, setAdjust] = useState<AdjustMode | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [portalBusy, setPortalBusy] = useState(false);
  const togglePortal = async (visible: boolean) => {
    setPortalBusy(true);
    try { await setPortalVisibility([id], visible); await q.refetch(); }
    catch (e: any) { notify('Kaydedilemedi', e?.message || '', 'error'); }
    finally { setPortalBusy(false); }
  };
  const setImage = async (base64: string | null) => {
    setImageBusy(true);
    try { await uploadProductImage(id, base64); await q.refetch(); notify(base64 ? 'Fotoğraf kaydedildi' : 'Fotoğraf kaldırıldı'); }
    catch (e: any) { notify('Fotoğraf kaydedilemedi', e?.message || ''); }
    finally { setImageBusy(false); }
  };

  if (q.isLoading) return <><Stack.Screen options={{ title: kind === 'product' ? 'Ürün' : 'Hammadde' }} /><Loading /></>;
  const head = q.data?.product ?? q.data?.material;
  if (q.error || !head) return <><Stack.Screen options={{ title: kind === 'product' ? 'Ürün' : 'Hammadde' }} /><ErrorState message={(q.error as Error)?.message || 'Kayıt bulunamadı'} onRetry={() => { void q.refetch(); }} /></>;
  const unit = kind === 'product' ? (q.data!.product!.unit || 'çift') : materialUnit(q.data!.material);
  const noStock = kind === 'product' && q.data!.product!.trackStock === false;
  const item = { id: head.id, name: head.name, stock: head.stock, unit };
  const depots = q.data!.depots ?? [];
  const entries = q.data!.entries.slice(0, MAX_ROWS);

  return (
    <>
      <Stack.Screen options={{ title: head.name }} />
      <Screen refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }}>
        {kind === 'product' ? (
          canWrite ? (
            <ProductImageField
              productId={id}
              imageUpdatedAt={q.data!.product!.imageUpdatedAt}
              busy={imageBusy}
              onPicked={img => { void setImage(img.base64); }}
              onRemove={() => { void setImage(null); }}
            />
          ) : q.data!.product!.imageUpdatedAt ? (
            <View style={{ alignItems: 'center' }}>
              <ProductThumb productId={id} imageUpdatedAt={q.data!.product!.imageUpdatedAt} size={180} />
            </View>
          ) : null
        ) : null}
        <Card style={{ backgroundColor: c.strong, borderColor: c.strong }}>
          <T variant="small" color={c.strongText} style={{ opacity: 0.8 }}>{kind === 'product' ? 'Ürün stoku' : depots.length ? 'Hammadde stoku (bütün depolar)' : 'Hammadde stoku (ana depo)'}</T>
          <T variant={noStock ? 'heading' : 'moneyLarge'} color={!noStock && head.stock < 0 ? c.strongNegative : c.strongText} fit testID="stock-current">{noStock ? 'Stok takibi kapalı' : `${formatQty(head.stock)} ${unit}`}</T>
          {!noStock && head.stock < 0 ? <T variant="small" color={c.strongNegative}>Stok eksiye düşmüş</T> : null}
        </Card>

        {depots.length ? (
          <Card style={{ padding: 0, gap: 0 }} testID="stock-depots">
            {/* Boş depo gösterilmez; eksiye düşen gösterilir */}
            {depots.filter(d => d.id === MAIN_ID || d.quantity !== 0).map(d => <ListRow key={d.id} title={d.name} right={`${formatQty(d.quantity)} ${unit}`} rightColor={d.quantity < 0 ? c.danger : c.text} onPress={() => router.push(`/depolar/${d.id}`)} />)}
          </Card>
        ) : null}
        {canWrite && depots.length && head.stock > 0 ? <Button title="Başka depoya taşı" icon="transfer" variant="secondary" testID="stock-transfer"
          onPress={() => router.push(`/depolar/tasi?urun=${id}&nereden=${depots.find(d => d.quantity > 0)?.id ?? 'ana'}`)} /> : null}

        {kind === 'product' && canWrite && !noStock && profile.recipe ? <ProductionSection productId={id} unit={unit} /> : null}
        {canWrite && !noStock ? (
          <View style={styles.actions}>
            <Button title="Giriş" icon="arrowDown" variant={kind === 'product' && profile.recipe ? 'secondary' : 'primary'} onPress={() => setAdjust('in')} style={styles.action} testID="stock-in" />
            <Button title="Çıkış" icon="arrowUp" variant="secondary" onPress={() => setAdjust('out')} style={styles.action} testID="stock-out" />
            {kind === 'material' ? (
              <Button title="Sayım" icon="edit" variant="secondary" onPress={() => setAdjust('count')} style={styles.action} testID="stock-count" />
            ) : null}
          </View>
        ) : null}

        {kind === 'product' && canWrite && !noStock && isSized({ unit, sized: q.data!.product!.sized ?? null }) ? <SizeStockCard productId={id} unit={unit} sizes={productSizes({ unit, sizes: q.data!.product!.sizes } as any)} /> : null}

        {kind === 'product' && canWrite && profile.recipe ? (
          <Button title="Koli etiketi" icon="barcode" variant="secondary" onPress={() => router.push(`/koli/etiket?productId=${id}`)} testID="product-koli" />
        ) : null}

        {kind === 'product' && canCost ? (
          <Button title="Maliyet ve kâr" icon="calculator" variant="secondary" onPress={() => router.push(`/maliyet/${id}`)} testID="product-cost" />
        ) : null}

        {kind === 'product' && canWrite ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '600' }}>Portalda göster</T>
              <T variant="small">Açıkken müşteriler bu ürünü portal kataloğunda görüp sipariş verebilir.</T>
            </View>
            <Switch value={!!q.data!.product!.portalVisible} disabled={portalBusy} onValueChange={v => { void togglePortal(v); }}
              trackColor={{ true: c.primary }} testID="product-portal-visible" />
          </Card>
        ) : null}
        {kind === 'product' && canWrite && (isPairUnit(unit) || (profile.productOptions && !noStock)) ? (
          <ColorsCard productId={id} colors={q.data!.product!.colors ?? []} onSaved={async () => { await q.refetch(); }} />
        ) : null}

        <Section title="Hareketler">
          <Card style={{ padding: 0, gap: 0 }}>
            {entries.length === 0 ? <View style={{ padding: 16 }}><T variant="small">Henüz hareket yok.</T></View> : entries.map(e => {
              const amount = (kind === 'product' ? e.qty : e.kgAmount) ?? 0;
              const label = e.type === 'stok_ayar' ? e.party : (MOVE_LABEL[e.type] ?? e.type);
              const who = e.type === 'stok_ayar' || e.party === 'Manuel Düzeltme' ? (e.notes || e.product || null) : e.party;
              const moved = e.type === 'tasima';
              return (
                <ListRow
                  key={e.id}
                  testID={`move-${e.id}`}
                  title={`${label}${e.invoiceNo ? ` · ${e.invoiceNo}` : ''}`}
                  subtitle={[formatDate(e.date), who, e.depot].filter(Boolean).join(' · ')}
                  right={`${amount > 0 && !moved ? '+' : ''}${formatQty(amount)} ${unit}`}
                  rightColor={moved ? c.textSecondary : amount < 0 ? c.danger : c.success}
                />
              );
            })}
          </Card>
          {q.data!.entries.length > MAX_ROWS ? (
            <T variant="small" style={{ textAlign: 'center' }}>Son {MAX_ROWS} hareket gösteriliyor. Tamamı web uygulamasında.</T>
          ) : null}
        </Section>
      </Screen>
      {adjust ? <StockAdjustModal key={adjust} kind={kind} item={item} initialMode={adjust} depots={depots} onClose={() => setAdjust(null)} /> : null}
    </>
  );
}

// G-27 A-1: ürünün hazır renkleri; yeni siparişte düğme olarak çıkar
function ColorsCard({ productId, colors, onSaved }: { productId: string; colors: string[]; onSaved: () => Promise<void> }) {
  const c = useTheme();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (next: string[]) => {
    setBusy(true);
    try {
      await api(`/api/products/${productId}/colors`, { method: 'PUT', body: { colors: next } });
      await onSaved();
      setText('');
    } catch (e: any) { notify('Renkler kaydedilemedi', e?.message || '', 'error'); } finally { setBusy(false); }
  };
  const add = () => {
    const extra = splitColors(text);
    if (!extra.length) return;
    void save([...colors, ...extra]);
  };
  return (
    <Card style={{ gap: 8 }} testID="product-colors">
      <T style={{ fontWeight: '600' }}>Renkler</T>
      <T variant="small">Yeni siparişte bu renkler tek dokunuşla seçilir.</T>
      {colors.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {colors.map(col => (
            <Pressable key={col} onPress={() => { void save(colors.filter(x => x !== col)); }} disabled={busy} accessibilityRole="button"
              accessibilityLabel={`${col} rengini kaldır`} testID={`product-color-${col}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: c.border, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6 }}>
              <T>{col}</T>
              <T color={c.textMuted}>×</T>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Field label="Renk ekle" value={text} onChangeText={setText} placeholder="Siyah, Beyaz" onSubmitEditing={add} returnKeyType="done" testID="product-color-input" />
        </View>
        <Button title="Ekle" variant="secondary" onPress={add} loading={busy} disabled={!text.trim()} testID="product-color-add" />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexGrow: 1, flexBasis: '28%' },
});
