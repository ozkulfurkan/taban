import { useInfiniteQuery } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CekActionModal } from '@/components/cek-actions';
import { Icon } from '@/components/icon';
import { Sheet } from '@/components/sheet';
import { Badge, Button, Card, Empty, ErrorState, Field, Loading, T } from '@/components/ui';
import { api } from '@/core/api';
import { useCanWrite } from '@/core/auth';
import { notify } from '@/core/dialog';
import { availableActions, DURUM_LABEL, type BulkAction, type Cek } from '@/core/cek';
import { formatDate, money } from '@/core/format';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { daysToVade, totalsByCurrency, vadeTone, weightedAvgVade } from '@shared/cek';
import { kurFarki, kurKarsiligi, todayRate } from '@shared/cek-kur';

type Page = { cekler: Cek[]; page: number; pages: number; totals: { currency: string; count: number; total: number; avgVadeMs: number | null }[] };

const TABS: { key: string; label: string }[] = [
  { key: 'PORTFOY', label: 'Portföy' },
  { key: 'BANKAYA_VERILDI', label: 'Bankada' },
  { key: 'TEDARIKCI_VERILDI', label: 'Tedarikçide' },
  { key: 'ODENDI', label: 'Ödendi' },
  { key: '', label: 'Tümü' },
];
/** "Kur takipli" sekmesi: işaretli çekler, durumdan bağımsız (tedarikçiye verilse de listelenir) */
const KUR = 'KUR';
/** "Makbuz" sekmesi: faturalı, makbuzu kesilmemiş çekler (web'deki "Makbuz kesilecek çekler") */
const MAKBUZ = 'MAKBUZ';

export default function Cekler() {
  const c = useTheme();
  const canWrite = useCanWrite();
  const [durum, setDurum] = useState('PORTFOY');
  const [vade, setVade] = useState<'' | 'overdue' | 'week'>('');
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Record<string, Cek>>({});
  const [action, setAction] = useState<{ kind: BulkAction; cekler: Cek[] } | null>(null);
  const [detail, setDetail] = useState<Cek | null>(null);
  const rates = useApi<{ usd: number; eur: number }>('/api/exchange-rates');
  const insets = useSafeAreaInsets();
  // Arama: borçlu, çek sahibi, seri no, banka, açıklama (sunucuda)
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => { const t = setTimeout(() => setTerm(search.trim()), 350); return () => clearTimeout(t); }, [search]);
  const makbuz = durum === MAKBUZ;
  const kur = durum === KUR;
  const pending = useApi<Page & { total: number }>('/api/cek', { makbuz: 'bekleyen', page: 1 });
  const pendingCount = pending.data?.total ?? 0;
  const [marking, setMarking] = useState<string | null>(null);

  const q = useInfiniteQuery({
    queryKey: ['cekler', durum, vade, term],
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => api<Page>('/api/cek', {
      query: makbuz ? { page: pageParam, makbuz: 'bekleyen', vade, q: term }
        : kur ? { page: pageParam, kurTakip: '1', vade, q: term }
        : { page: pageParam, durum, vade, q: term }, signal,
    }),
    getNextPageParam: last => (last.page < last.pages ? last.page + 1 : undefined),
  });
  const rows = useMemo(() => q.data?.pages.flatMap(p => p.cekler) ?? [], [q.data]);
  const totals = q.data?.pages[0]?.totals ?? [];

  const sel = Object.values(selected);
  const acts = availableActions(sel);
  const avg = sel.length ? weightedAvgVade(sel, rates.data ?? {}) : null;

  const toggle = (ch: Cek) => setSelected(s => {
    const n = { ...s };
    if (n[ch.id]) delete n[ch.id]; else n[ch.id] = ch;
    return n;
  });
  const clearSel = () => { setSelected({}); setSelecting(false); };
  const changeTab = (k: string) => { setDurum(k); clearSel(); };

  /** Makbuz kesildi / geri al (G-29) */
  const markReceipt = async (cek: Cek, done: boolean) => {
    setMarking(cek.id);
    try {
      await api(`/api/cek/${cek.id}`, { method: 'PATCH', body: { makbuzKesildi: done } });
      await Promise.all([q.refetch(), pending.refetch()]);
      setDetail(null);
      notify(done ? 'Makbuz kesildi olarak işaretlendi' : 'Makbuz bekleyenlere geri alındı');
    } catch (e: any) {
      notify('Kaydedilemedi', e?.message || '');
    } finally {
      setMarking(null);
    }
  };

  const list = (
    <FlatList
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: c.background }}
      contentContainerStyle={{ paddingBottom: sel.length ? 260 : 24 }}
      data={q.isLoading || q.error ? [] : rows}
      keyExtractor={r => r.id}
      ListHeaderComponent={
        <View style={{ gap: 12, paddingVertical: 12 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
            {TABS.map(t => <Chip key={t.key} label={t.label} on={durum === t.key} onPress={() => changeTab(t.key)} />)}
            <Chip label="Kur takipli" on={kur} onPress={() => changeTab(KUR)} testID="cek-tab-kur" />
            <Chip label={pendingCount ? `Makbuz (${pendingCount})` : 'Makbuz'} on={makbuz} tone="warning" onPress={() => changeTab(MAKBUZ)} testID="cek-tab-makbuz" />
          </ScrollView>
          <View style={{ paddingHorizontal: 16 }}>
            <Field label="Ara" placeholder="Borçlu, çek sahibi, seri no, banka" value={search} onChangeText={setSearch}
              autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" testID="cek-search" />
          </View>
          {makbuz ? (
            <T variant="small" style={{ paddingHorizontal: 16 }}>Faturalı çekler: makbuzu kesince &quot;Kesildi&quot;ye dokunun, listeden kalkar.</T>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16 }}>
            <Chip label="Vadesi geçmiş" on={vade === 'overdue'} tone="danger" onPress={() => setVade(v => (v === 'overdue' ? '' : 'overdue'))} />
            <Chip label="Bu hafta" on={vade === 'week'} tone="warning" onPress={() => setVade(v => (v === 'week' ? '' : 'week'))} />
          </View>
          {totals.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
              {totals.map(t => (
                <Card key={t.currency} style={{ minWidth: 150, gap: 2, paddingVertical: 10 }} testID={`cek-total-${t.currency}`}>
                  <T variant="small">{t.count} çek · {t.currency}</T>
                  <T variant="money">{money(t.total, t.currency)}</T>
                  {t.avgVadeMs ? <T variant="small">Ort. vade {formatDate(t.avgVadeMs)}</T> : null}
                </Card>
              ))}
            </ScrollView>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        q.isLoading ? <Loading /> : q.error
          ? <ErrorState message={(q.error as Error).message} onRetry={() => { void q.refetch(); }} />
          : <Empty message="Bu filtrede çek yok." />
      }
      renderItem={({ item }) => (
        <CekRow
          cek={item}
          rates={rates.data}
          selecting={selecting}
          checked={!!selected[item.id]}
          onPress={() => (selecting ? toggle(item) : setDetail(item))}
          onLongPress={canWrite ? () => { setSelecting(true); toggle(item); } : undefined}
          onReceipt={makbuz && canWrite && !selecting ? () => { void markReceipt(item, true); } : undefined}
          receiptBusy={marking === item.id}
        />
      )}
      onEndReachedThreshold={0.4}
      onEndReached={() => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} />}
    />
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Çekler',
          headerRight: canWrite ? () => (
            <View style={{ flexDirection: 'row', gap: 18, alignItems: 'center' }}>
              <Pressable onPress={() => (selecting ? clearSel() : setSelecting(true))} hitSlop={10} accessibilityRole="button" testID="cek-select">
                <T color={c.primary} style={{ fontWeight: '600' }}>{selecting ? 'Bitti' : 'Seç'}</T>
              </Pressable>
              <Pressable onPress={() => router.push('/cekler/yeni')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Yeni çek" testID="cek-new">
                <Icon name="plus" size={24} color={c.primary} />
              </Pressable>
            </View>
          ) : undefined,
        }}
      />

      {list}

      {/* Seçim çubuğu ekranın altında (alt sekme yok); telefonun alt güvenli alanı kadar boşluk bırakılır */}
      {sel.length ? (
        <View style={[styles.bar, { backgroundColor: c.card, borderTopColor: c.border, paddingBottom: insets.bottom + 12 }]} testID="cek-selection">
          <View style={styles.between}>
            <T style={{ fontWeight: '700' }}>{sel.length} çek seçildi</T>
            <Pressable onPress={clearSel} hitSlop={8} accessibilityRole="button"><T color={c.primary}>Temizle</T></Pressable>
          </View>
          <View style={styles.between} testID="cek-selection-summary">
            <View style={{ flex: 1, minWidth: 0 }}>
              <T variant="small">Toplam tutar</T>
              {totalsByCurrency(sel).map(t => (
                <T key={t.currency} variant="money" style={{ fontSize: 17 }} testID={`cek-selection-total-${t.currency}`}>{money(t.total, t.currency)}</T>
              ))}
            </View>
            {avg ? (
              <View style={{ alignItems: 'flex-end' }}>
                <T variant="small">Ortalama vade</T>
                <T style={{ fontWeight: '700', fontSize: 17 }} testID="cek-selection-avg">{formatDate(avg.date)}</T>
                <T variant="small" color={avg.days < 0 ? c.danger : undefined}>{avg.days >= 0 ? `${avg.days} gün kaldı` : `${-avg.days} gün geçti`}</T>
              </View>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {acts.bank ? <Button title="Bankaya" variant="secondary" onPress={() => setAction({ kind: 'bank', cekler: sel })} style={{ flex: 1 }} testID="cek-act-bank" /> : null}
            {acts.supplier ? <Button title="Tedarikçiye" variant="secondary" onPress={() => setAction({ kind: 'supplier', cekler: sel })} style={{ flex: 1 }} testID="cek-act-supplier" /> : null}
            {acts.collect ? <Button title="Tahsil et" onPress={() => setAction({ kind: 'collect', cekler: sel })} style={{ flex: 1 }} testID="cek-act-collect" /> : null}
          </View>
          {!acts.bank && !acts.collect ? <T variant="small" color={c.warning}>Seçili çeklerin durumu toplu işlem için uygun değil.</T> : null}
        </View>
      ) : null}

      {action ? (
        <CekActionModal action={action.kind} cekler={action.cekler} onClose={() => setAction(null)} onDone={() => { setAction(null); clearSel(); }} />
      ) : null}

      <Sheet
        placement="top"
        visible={!!detail}
        onClose={() => setDetail(null)}
        title={detail ? `${detail.borclu} · ${money(detail.tutar, detail.currency)}` : ''}
        actions={detail && canWrite ? [
          ...(availableActions([detail]).bank ? [{ label: 'Bankaya ver', icon: 'wallet' as const, onPress: () => setAction({ kind: 'bank', cekler: [detail] }) }] : []),
          ...(availableActions([detail]).supplier ? [{ label: 'Tedarikçiye ver', icon: 'arrowUp' as const, onPress: () => setAction({ kind: 'supplier', cekler: [detail] }) }] : []),
          ...(availableActions([detail]).collect ? [{ label: 'Tahsil et', icon: 'arrowDown' as const, onPress: () => setAction({ kind: 'collect', cekler: [detail] }) }] : []),
          ...(detail.faturali ? [detail.makbuzKesildi
            ? { label: 'Makbuz kesilmedi (geri al)', icon: 'undo' as const, onPress: () => { void markReceipt(detail, false); } }
            : { label: 'Makbuz kesildi', icon: 'check' as const, onPress: () => { void markReceipt(detail, true); } }] : []),
          ...(detail.customer ? [{ label: `Müşteri: ${detail.customer.name}`, icon: 'people' as const, onPress: () => router.push(`/cariler/customer/${detail.customer!.id}`) }] : []),
          ...(detail.supplier ? [{ label: `Tedarikçi: ${detail.supplier.name}`, icon: 'people' as const, onPress: () => router.push(`/cariler/supplier/${detail.supplier!.id}`) }] : []),
        ] : []}
      >
        {detail ? (
          <View style={{ gap: 4 }}>
            {detail.cekSahibi ? <T variant="small" testID="cek-detail-owner">Çek sahibi: {detail.cekSahibi}</T> : null}
            {detail.faturali ? (
              <T variant="small" testID="cek-detail-receipt">Faturalı · {detail.makbuzKesildi ? `makbuz kesildi${detail.makbuzAt ? ` (${formatDate(detail.makbuzAt)})` : ''}` : 'makbuz bekliyor'}</T>
            ) : null}
            <T variant="small">Durum: {DURUM_LABEL[detail.durum] ?? detail.durum}{detail.bankAccount ? ` · ${detail.bankAccount.name}` : ''}</T>
            <T variant="small">Vade: {formatDate(detail.vadesi)}{detail.islemTarihi ? ` · İşlem: ${formatDate(detail.islemTarihi)}` : ''}</T>
            {detail.bankasi || detail.seriNo ? <T variant="small">{[detail.bankasi, detail.seriNo ? `Seri ${detail.seriNo}` : ''].filter(Boolean).join(' · ')}</T> : null}
            {detail.customerAmount ? <T variant="small">Müşteriye yansıyan: {money(detail.customerAmount, '').trim()}</T> : null}
            {detail.kurTakip ? (() => {
              const today = todayRate(rates.data, detail.kurDoviz);
              const kf = kurFarki(detail.tutar, detail.kurAlisKuru, today);
              return (
                <T variant="small" testID="cek-detail-kur">
                  Kur takipli · {detail.kurDoviz} · alış kuru {detail.kurAlisKuru?.toLocaleString('tr-TR', { maximumFractionDigits: 4 })}
                  {kf ? ` · bugün ${today!.toLocaleString('tr-TR', { maximumFractionDigits: 4 })} · ≈ ${money(kf.dovizTutar, detail.kurDoviz || '')} · fark ${kf.farkTl >= 0 ? '+' : ''}${money(kf.farkTl, 'TRY')} (%${kf.farkYuzde.toLocaleString('tr-TR')})` : ''}
                </T>
              );
            })() : null}
            {detail.aciklama ? <T variant="small">{detail.aciklama}</T> : null}
          </View>
        ) : null}
      </Sheet>
    </>
  );
}

function CekRow({ cek, rates, selecting, checked, onPress, onLongPress, onReceipt, receiptBusy }: {
  cek: Cek; rates?: { usd?: number; eur?: number } | null; selecting: boolean; checked: boolean; onPress: () => void; onLongPress?: () => void;
  /** Makbuz sekmesinde "Kesildi" */
  onReceipt?: () => void; receiptBusy?: boolean;
}) {
  const c = useTheme();
  const tone = vadeTone(cek);
  const d = daysToVade(cek.vadesi);
  const vadeColor = tone === 'overdue' ? c.danger : tone === 'soon' ? c.warning : c.textSecondary;
  const active = tone !== 'normal' || cek.durum === 'PORTFOY' || cek.durum === 'BANKAYA_VERILDI';
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked } : undefined}
      testID={`cek-${cek.id}`}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: checked ? c.primarySoft : tone === 'overdue' ? c.dangerSoft : c.card, borderBottomColor: c.border },
        pressed && { opacity: 0.7 },
      ]}
    >
      {selecting ? (
        <View style={[styles.check, { borderColor: checked ? c.primary : c.textMuted, backgroundColor: checked ? c.primary : 'transparent' }]}>
          {checked ? <T color="#fff" style={{ fontSize: 12, fontWeight: '700' }}>✓</T> : null}
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T style={{ fontWeight: '600' }} numberOfLines={1}>{cek.customer?.name || cek.borclu}</T>
        {cek.cekSahibi && cek.cekSahibi !== (cek.customer?.name || cek.borclu) ? (
          <T variant="small" numberOfLines={1} testID={`cek-owner-${cek.id}`}>Çek sahibi: {cek.cekSahibi}</T>
        ) : null}
        <T variant="small" numberOfLines={1}>{[cek.bankasi, cek.seriNo].filter(Boolean).join(' · ') || cek.borclu}</T>
        {cek.kurTakip ? (() => {
          const kf = kurFarki(cek.tutar, cek.kurAlisKuru, todayRate(rates, cek.kurDoviz));
          return (
            <T variant="small" color={c.primary} numberOfLines={2} testID={`cek-kur-${cek.id}`}>
              Kur takipli · {cek.kurDoviz} {cek.kurAlisKuru?.toLocaleString('tr-TR', { maximumFractionDigits: 4 })}
              {kurKarsiligi(cek.tutar, cek.kurAlisKuru) != null ? ` · ≈ ${money(kurKarsiligi(cek.tutar, cek.kurAlisKuru)!, cek.kurDoviz || '')}` : ''}
              {kf ? ` · ${kf.farkTl >= 0 ? '+' : ''}${money(kf.farkTl, 'TRY')}` : ''}
            </T>
          );
        })() : null}
        <T variant="small" color={vadeColor} testID={`cek-vade-${cek.id}`}>
          Vade {formatDate(cek.vadesi)}
          {active ? ` · ${d < 0 ? `${-d} gün geçti` : d === 0 ? 'bugün' : `${d} gün kaldı`}` : ''}
        </T>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <T variant="money" color={tone === 'overdue' ? c.danger : undefined}>{money(cek.tutar, cek.currency)}</T>
        {onReceipt ? (
          <Pressable onPress={onReceipt} disabled={receiptBusy} hitSlop={8} accessibilityRole="button" testID={`cek-receipt-${cek.id}`}
            style={[styles.receipt, { borderColor: c.success, opacity: receiptBusy ? 0.5 : 1 }]}>
            <T variant="small" color={c.success} style={{ fontWeight: '700' }}>{receiptBusy ? '…' : 'Kesildi'}</T>
          </Pressable>
        ) : (
          <Badge label={DURUM_LABEL[cek.durum] ?? cek.durum} tone={cek.durum === 'ODENDI' ? 'success' : cek.durum === 'BANKAYA_VERILDI' ? 'primary' : 'neutral'} />
        )}
      </View>
    </Pressable>
  );
}

function Chip({ label, on, onPress, tone, testID }: { label: string; on: boolean; onPress: () => void; tone?: 'danger' | 'warning'; testID?: string }) {
  const c = useTheme();
  const accent = tone === 'danger' ? c.danger : tone === 'warning' ? c.warning : c.primary;
  return (
    <Pressable onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: on }} testID={testID}
      style={[styles.chip, { borderColor: on ? accent : c.border, backgroundColor: on ? c.card : c.card }]}>
      <T color={on ? accent : c.textSecondary} style={{ fontWeight: on ? '700' : '500' }}>{label}</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  chip: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  receipt: { borderWidth: 1.5, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, gap: 10, borderTopWidth: StyleSheet.hairlineWidth },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
