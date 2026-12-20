import { useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Sheet } from '@/components/sheet';
import { Badge, Button, Card, ErrorState, Loading, Screen, Section, T } from '@/components/ui';
import { api } from '@/core/api';
import { useCanDelete, useCanWrite } from '@/core/auth';
import { confirm, notify } from '@/core/dialog';
import { formatDate, money } from '@/core/format';
import { useApi } from '@/core/query';
import { issueBody, pendingRows, type PendingRow } from '@/core/receipt-rows';
import { receiptTotalText, shareReceiptLink, shareReceiptPdf, type ReceiptRow } from '@/core/receipts';
import type { PartyKind } from '@/core/statement';
import { useTheme } from '@/hooks/use-theme';

const TYPE_LABEL: Record<string, string> = { TAHSILAT: 'Tahsilat', TEDIYE: 'Tediye', CEK_IADE: 'Çek iade' };
const TYPE_TONE: Record<string, 'success' | 'warning' | 'primary'> = { TAHSILAT: 'success', TEDIYE: 'warning', CEK_IADE: 'primary' };

// Cari makbuzları (G-55): makbuzu bekleyen tahsilat / ödeme ve çeklerden makbuz kesilir;
// kesilen makbuz PDF ya da link olarak paylaşılır, hatalıysa silinir (kayıtlar yeniden bekleyenlere düşer).
export default function Makbuzlar() {
  const c = useTheme();
  const qc = useQueryClient();
  const canWrite = useCanWrite();
  const canDelete = useCanDelete();
  const { kind, id } = useLocalSearchParams<{ kind: PartyKind; id: string }>();
  const k: PartyKind = kind === 'supplier' ? 'supplier' : 'customer';
  const partyKey = k === 'customer' ? 'customerId' : 'supplierId';
  const party = useApi<{ name: string; currency: string }>(`/api/${k === 'customer' ? 'customers' : 'suppliers'}/${id}`);
  const list = useApi<{ receipts: ReceiptRow[]; total: number }>('/api/receipts', { [partyKey]: id, limit: 100 });
  const cand = useApi<any>(canWrite ? '/api/receipts/candidates' : null, { type: k === 'customer' ? 'TAHSILAT' : 'TEDIYE', [partyKey]: id });
  const pending = useMemo(() => pendingRows(cand.data), [cand.data]);

  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [menu, setMenu] = useState<ReceiptRow | null>(null);

  const refresh = async () => {
    await Promise.all([list.refetch(), cand.refetch()]);
    qc.invalidateQueries({ queryKey: [`/api/${k === 'customer' ? 'customers' : 'suppliers'}/${id}`] });
  };

  const selected = pending.filter(r => picked[r.id]);
  const issue = async (rows: PendingRow[]) => {
    if (!rows.length) return;
    setBusy('issue');
    try {
      const r = await api<ReceiptRow>('/api/receipts', { method: 'POST', body: issueBody(k, id, rows) });
      setPicked({});
      await refresh();
      if (await confirm(`${r.no} kesildi`, 'Makbuzu PDF olarak paylaşmak ister misiniz?', 'PDF paylaş')) {
        await shareReceiptPdf(r.id);
      }
    } catch (e: any) {
      notify('Makbuz kesilemedi', e?.message || '');
    } finally { setBusy(null); }
  };

  const run = async (key: string, fn: () => Promise<unknown>, failTitle: string) => {
    setBusy(key);
    try { await fn(); } catch (e: any) { notify(failTitle, e?.message || ''); } finally { setBusy(null); }
  };

  const remove = async (r: ReceiptRow) => {
    const ok = await confirm(`${r.no} silinsin mi?`, r.type === 'CEK_IADE'
      ? 'Çek iadesi geri alınır: çekler ve silinen ödemeler eski haline döner.'
      : 'Makbuz listeden kalkar; kayıtları yeniden makbuz kesilebilir hale gelir.', 'Sil', true);
    if (!ok) return;
    await run(`del-${r.id}`, async () => {
      await api(`/api/receipts/${r.id}`, { method: 'POST', body: { action: 'delete' } });
      await refresh();
    }, 'Makbuz silinemedi');
  };

  const title = 'Makbuzlar';
  if (list.isLoading || party.isLoading) return <><Stack.Screen options={{ title }} /><Loading /></>;
  if (list.error || party.error) {
    return <><Stack.Screen options={{ title }} /><ErrorState message={((list.error || party.error) as Error).message} onRetry={() => { void list.refetch(); void party.refetch(); }} /></>;
  }
  const receipts = list.data?.receipts ?? [];
  const partyName = party.data?.name ?? '';

  return (
    <>
      <Stack.Screen options={{ title }} />
      <Screen refreshing={list.isRefetching || cand.isRefetching} onRefresh={() => { void refresh(); }}>
        <T variant="heading">{partyName}</T>

        {canWrite ? (
          <Section
            title={`Makbuzu bekleyenler (${pending.length})`}
            action={pending.length > 1 ? (
              <Pressable onPress={() => setPicked(selected.length === pending.length ? {} : Object.fromEntries(pending.map(r => [r.id, true])))}
                testID="pending-toggle-all" hitSlop={8}>
                <T variant="small" color={c.primary}>{selected.length === pending.length ? 'Seçimi kaldır' : 'Tümünü seç'}</T>
              </Pressable>
            ) : undefined}
          >
            {cand.isLoading ? <Loading /> : pending.length === 0 ? (
              <Card><T variant="small">Makbuzu kesilmemiş kayıt yok.</T></Card>
            ) : (
              <Card style={{ paddingVertical: 4 }}>
                {pending.map(r => (
                  <Pressable key={r.id} onPress={() => setPicked(p => ({ ...p, [r.id]: !p[r.id] }))} testID="pending-row"
                    accessibilityRole="checkbox" accessibilityState={{ checked: !!picked[r.id] }}
                    style={[styles.row, { borderBottomColor: c.border }]}>
                    <Icon name={picked[r.id] ? 'checkbox' : 'circle'} size={22} color={picked[r.id] ? c.primary : c.textMuted} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T numberOfLines={1} style={{ fontWeight: '600' }}>{r.title}</T>
                      <T variant="small" numberOfLines={1}>{formatDate(r.date)}{r.sub ? ` · ${r.sub}` : ''}</T>
                    </View>
                    <T variant="money">{money(r.amount, r.currency)}</T>
                  </Pressable>
                ))}
              </Card>
            )}
            {pending.length > 0 ? (
              <Button title={selected.length ? `Makbuz kes (${selected.length})` : 'Kayıt seçin'} icon="doc" testID="pending-issue"
                disabled={!selected.length} loading={busy === 'issue'} onPress={() => { void issue(selected); }} />
            ) : null}
          </Section>
        ) : null}

        <Section title={`Kesilen makbuzlar (${list.data?.total ?? receipts.length})`}>
          {receipts.length === 0 ? <Card><T variant="small">Bu cari için kesilmiş makbuz yok.</T></Card> : (
            <Card style={{ paddingVertical: 4 }}>
              {receipts.map(r => (
                <Pressable key={r.id} onPress={() => setMenu(r)} testID="receipt-row" accessibilityRole="button"
                  style={[styles.row, { borderBottomColor: c.border }]}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <T style={{ fontWeight: '600' }}>{r.no}</T>
                      <Badge label={TYPE_LABEL[r.type] ?? r.type} tone={TYPE_TONE[r.type] ?? 'neutral'} />
                    </View>
                    <T variant="small">{formatDate(r.date)}</T>
                  </View>
                  <T variant="money">{receiptTotalText(r.lines)}</T>
                  {busy?.endsWith(r.id) ? <Loading /> : <Icon name="chevron" size={14} color={c.textMuted} />}
                </Pressable>
              ))}
            </Card>
          )}
        </Section>
      </Screen>

      <Sheet
        visible={!!menu}
        onClose={() => setMenu(null)}
        title={menu ? `${menu.no}` : ''}
        description={menu ? `${TYPE_LABEL[menu.type] ?? ''} · ${formatDate(menu.date)} · ${receiptTotalText(menu.lines)}` : undefined}
        actions={menu ? [
          { label: 'PDF paylaş (WhatsApp, e-posta…)', icon: 'pdf', testID: 'receipt-pdf',
            onPress: () => { const r = menu; setMenu(null); void run(`pdf-${r.id}`, () => shareReceiptPdf(r.id), 'PDF oluşturulamadı'); } },
          { label: 'Link gönder', icon: 'link', testID: 'receipt-link',
            onPress: () => { const r = menu; setMenu(null); void run(`link-${r.id}`, () => shareReceiptLink(r.id, partyName), 'Link paylaşılamadı'); } },
          ...(canDelete ? [{ label: 'Sil', icon: 'trash' as const, destructive: true, testID: 'receipt-delete',
            onPress: () => { const r = menu; setMenu(null); void remove(r); } }] : []),
        ] : []}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 4, borderBottomWidth: StyleSheet.hairlineWidth },
});
