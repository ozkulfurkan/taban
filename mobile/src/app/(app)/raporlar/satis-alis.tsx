import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Chips } from '@/components/chips';
import { DateField } from '@/components/date-field';
import { Sheet } from '@/components/sheet';
import { Button, Card, Empty, ErrorState, ListRow, Loading, Screen, Section, Segmented, T } from '@/components/ui';
import { api } from '@/core/api';
import { useAuth } from '@/core/auth';
import { notify } from '@/core/dialog';
import { formatDate } from '@/core/format';
import { useApi } from '@/core/query';
import { bucketText, changeText, periodText, qtyText, reportHtml, type ReportDoc, type ReportLine, type ReportRows, type ReportSummary, type Side } from '@/core/report';
import { shareHtmlPdf } from '@/core/share-html';
import { useTheme } from '@/hooks/use-theme';
import { PERIOD_PRESETS, presetRange, type PeriodPreset } from '@shared/reports/period';
import { GROUP_LABELS, PAYMENT_LABELS, fmtMoney, fmtQty } from '@shared/reports/registry';

const PAGE = 50;
type Target = 'TRY' | 'USD' | 'EUR';

// Satış ve Alış raporu: dönem, gruplama, özet, trend ve liste; satıra dokununca belgeleri açılır (web ile aynı hesap)
export default function SatisAlisRaporu() {
  const c = useTheme();
  const { user } = useAuth();
  const [side, setSide] = useState<Side>('sales');
  const [preset, setPreset] = useState<PeriodPreset>('month');
  const [range, setRange] = useState(() => presetRange('month'));
  const [groupBy, setGroupBy] = useState<string>('product');
  const [target, setTarget] = useState<Target>('TRY');
  const [payment, setPayment] = useState('');
  const [sort, setSort] = useState<'revenueTarget' | 'qty'>('revenueTarget');
  const [size, setSize] = useState(PAGE);
  const [options, setOptions] = useState(false);
  const [picked, setPicked] = useState<ReportLine | null>(null);
  const [busy, setBusy] = useState(false);

  const base = { side, groupBy, from: range.from, to: range.to, target, payment };
  const q = useApi<ReportSummary>('/api/reports/sales-purchases', base);
  const list = useApi<ReportRows>('/api/reports/sales-purchases/rows', { ...base, sort, pageSize: size });
  const refresh = () => { void q.refetch(); void list.refetch(); };
  const groups = GROUP_LABELS[side] as readonly { value: string; label: string }[];
  const groupLabel = groups.find(g => g.value === groupBy)?.label ?? '';

  const changeSide = (s: Side) => { setSide(s); setGroupBy('product'); setSize(PAGE); };
  const pickPreset = (p: PeriodPreset) => { setPreset(p); setSize(PAGE); if (p !== 'custom') setRange(presetRange(p)); };
  // Başlangıç bitişten sonraya alınırsa diğer uç da oraya gelir (boş rapor yerine geçerli aralık)
  const setFrom = (from: string) => setRange(r => ({ from, to: r.to < from ? from : r.to }));
  const setTo = (to: string) => setRange(r => ({ from: r.from > to ? to : r.from, to }));

  const share = async () => {
    if (!q.data) return;
    setBusy(true);
    try {
      const all = await api<ReportRows>('/api/reports/sales-purchases/rows', { query: { ...base, sort, pageSize: 'all' } });
      const companyName = user?.type === 'staff' ? user.companyName : null;
      await shareHtmlPdf(reportHtml({ side, groupLabel, companyName, report: q.data, rows: all }), side === 'sales' ? 'Satış raporu' : 'Alış raporu');
    } catch (e: any) { notify('PDF oluşturulamadı', e?.message ?? '', 'error'); } finally { setBusy(false); }
  };

  const s = q.data?.summary;
  const filterText = [target !== 'TRY' ? target : '', payment ? PAYMENT_LABELS[payment] : ''].filter(Boolean).join(' · ');

  return (
    <>
      <Stack.Screen options={{ title: 'Satış ve Alış' }} />
      <Screen refreshing={q.isRefetching} onRefresh={refresh}>
        <Segmented value={side} onChange={changeSide} options={[{ value: 'sales', label: 'Satış' }, { value: 'purchases', label: 'Alış' }]} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="radiogroup">
          {PERIOD_PRESETS.map(p => {
            const on = p.key === preset;
            return (
              <Pressable key={p.key} onPress={() => pickPreset(p.key)} accessibilityRole="radio" accessibilityState={{ selected: on }} testID={`period-${p.key}`}
                style={[styles.chip, { borderColor: on ? c.primary : c.border, backgroundColor: on ? c.primarySoft : c.card }]}>
                <T color={on ? c.primary : c.text} style={{ fontWeight: '600' }}>{p.key === 'custom' ? 'Tarih seç' : p.label}</T>
              </Pressable>
            );
          })}
        </ScrollView>
        {preset === 'custom' ? (
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}><DateField label="Başlangıç" value={range.from} onChange={setFrom} testID="report-from" /></View>
            <View style={{ flex: 1 }}><DateField label="Bitiş" value={range.to} onChange={setTo} testID="report-to" /></View>
          </View>
        ) : null}

        {q.isLoading ? <Loading /> : q.error || !q.data || !s ? (
          <ErrorState message={(q.error as Error)?.message || 'Rapor alınamadı'} onRetry={refresh} />
        ) : (
          <>
            <Card style={{ backgroundColor: c.strong, borderColor: c.strong, gap: 6 }} testID="sp-summary">
              <T variant="small" color={c.strongText} style={{ opacity: 0.8 }}>{side === 'sales' ? 'Toplam satış' : 'Toplam alış'} (KDV hariç) · {periodText(q.data.period)}</T>
              <T variant="moneyLarge" color={c.strongText} fit testID="sp-total">{fmtMoney(s.total.net, target)}</T>
              <T variant="small" color={c.strongText} testID="sp-change">{changeText(s.change.totalNet)}</T>
              <T variant="small" color={c.strongText}>{s.docCount} belge · {qtyText(s.qtyByUnit)}</T>
              {s.byCurrency.length > 1 || (s.byCurrency[0] && s.byCurrency[0].currency !== target) ? (
                <T variant="small" color={c.strongText} style={{ opacity: 0.8 }}>{s.byCurrency.map(x => fmtMoney(x.net, x.currency)).join(' + ')}</T>
              ) : null}
            </Card>
            {q.data.trend.length > 1 ? <Trend report={q.data} /> : null}

            <Chips label="Listele" value={groupBy} onChange={v => { setGroupBy(v); setSize(PAGE); }} options={groups.map(g => ({ value: g.value, label: g.label }))} testID="sp-group" />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title={filterText || 'Seçenekler'} icon="settings" variant="secondary" style={{ flex: 1 }} onPress={() => setOptions(true)} testID="sp-options" />
              <Button title="PDF paylaş" icon="pdf" variant="secondary" style={{ flex: 1 }} loading={busy} disabled={!list.data?.rows.length} onPress={() => { void share(); }} testID="sp-pdf" />
            </View>

            <Section title={groupLabel}>
              <Card style={{ padding: 0, gap: 0 }}>
                {list.isLoading ? <Loading /> : list.error ? <ErrorState message={(list.error as Error).message} onRetry={refresh} />
                  : !list.data?.rows.length ? <Empty message={side === 'sales' ? 'Bu dönemde satış yok.' : 'Bu dönemde alış yok.'} />
                  : list.data.rows.map(r => (
                    <ListRow key={r.key} testID={`sp-row-${r.key}`} title={r.name} subtitle={qtyText(r.qtyByUnit)}
                      right={fmtMoney(r.revenueTarget, target)} rightSub={`%${r.share.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`} onPress={() => setPicked(r)} />
                  ))}
              </Card>
              {list.data && list.data.total > list.data.rows.length && size < 200 ? (
                <Button title={`Daha fazla göster (${list.data.rows.length} / ${list.data.total})`} variant="ghost" onPress={() => setSize(200)} loading={list.isFetching} testID="sp-more" />
              ) : list.data && list.data.total > list.data.rows.length ? <T variant="small">İlk {list.data.rows.length} satır gösteriliyor; tamamı ({list.data.total}) PDF&apos;te.</T> : null}
            </Section>
            <T variant="small">İadeler düşülür; iptal ve taslak belgeler dahil değildir. {q.data.rates.note} kullanılır.</T>
          </>
        )}
      </Screen>

      <Sheet visible={options} onClose={() => setOptions(false)} title="Rapor seçenekleri">
        <Chips label="Tutarlar hangi para biriminde?" value={target} onChange={setTarget} options={(['TRY', 'USD', 'EUR'] as const).map(v => ({ value: v, label: v }))} testID="sp-target" />
        <Chips label="Ödeme durumu" value={payment} onChange={setPayment} testID="sp-payment"
          options={[{ value: '', label: 'Hepsi' }, ...Object.entries(PAYMENT_LABELS).map(([value, label]) => ({ value, label }))]} />
        <Chips label="Sıralama" value={sort} onChange={setSort} options={[{ value: 'revenueTarget', label: 'Tutara göre' }, { value: 'qty', label: 'Miktara göre' }]} testID="sp-sort" />
      </Sheet>
      {picked ? <Docs line={picked} query={{ ...base, key: picked.key }} side={side} onClose={() => setPicked(null)} /> : null}
    </>
  );
}

/** Dönem içi dağılım: çubuğa dokununca o günün / haftanın / ayın tutarı yazılır */
function Trend({ report: r }: { report: ReportSummary }) {
  const c = useTheme();
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(...r.trend.map(t => Math.abs(t.net)), 1);
  const sel = at != null ? r.trend[at] : null;
  const last = r.trend.length - 1;
  const name = { day: 'Günlük', week: 'Haftalık', month: 'Aylık' }[r.bucket];
  return (
    <Card style={{ gap: 8 }} testID="sp-trend">
      <T variant="label">{sel ? `${bucketText(sel.bucket, r.bucket)} · ${fmtMoney(sel.net, r.rates.target)}` : `${name} dağılım (çubuğa dokunun)`}</T>
      <View style={styles.bars}>
        {r.trend.map((t, i) => (
          <Pressable key={t.bucket} onPress={() => setAt(a => (a === i ? null : i))} style={styles.barHit} accessibilityRole="button" testID={`sp-bar-${i}`}
            accessibilityLabel={`${bucketText(t.bucket, r.bucket)}: ${fmtMoney(t.net, r.rates.target)}`}>
            <View style={{ height: Math.max(2, Math.round((Math.abs(t.net) / max) * 72)), borderTopLeftRadius: 4, borderTopRightRadius: 4,
              backgroundColor: t.net < 0 ? c.warning : c.primary, opacity: at == null || at === i ? 1 : 0.4 }} />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T variant="small">{bucketText(r.trend[0].bucket, r.bucket)}</T>
        <T variant="small">{bucketText(r.trend[last].bucket, r.bucket)}</T>
      </View>
    </Card>
  );
}

function Docs({ line, query, side, onClose }: { line: ReportLine; query: Record<string, string>; side: Side; onClose: () => void }) {
  const q = useApi<ReportDoc[]>('/api/reports/sales-purchases/docs', query);
  return (
    <Sheet visible onClose={onClose} title={line.name} description={`${qtyText(line.qtyByUnit)} · ${line.docCount} belge`}>
      {q.isLoading ? <Loading /> : q.error ? <ErrorState message={(q.error as Error).message} onRetry={() => { void q.refetch(); }} />
        : (q.data ?? []).map((d, i) => (
          <ListRow key={`${d.docId}-${i}`} testID={`sp-doc-${i}`} title={`${d.docNo}${d.isReturn ? ' · iade' : ''}`}
            subtitle={`${formatDate(d.date)} · ${query.groupBy === 'product' ? d.party : d.item}`}
            right={fmtMoney(d.net, d.currency)} rightSub={fmtQty(d.qty, d.unit)}
            onPress={() => { onClose(); router.push(side === 'sales' ? `/belgeler/satis/${d.docId}` : `/belgeler/alis/${d.docId}`); }} />
        ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chip: { borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: 76, gap: 2 },
  barHit: { flex: 1, height: 76, justifyContent: 'flex-end', maxWidth: 48 },
});
