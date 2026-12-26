import { useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { api } from '@/core/api';
import { useCanDelete, useCanWrite } from '@/core/auth';
import { confirm, notify } from '@/core/dialog';
import { GIB_DELETE_CONFIRM } from '@/core/einvoice';
import type { PdfDoc } from '@/core/doc-view';
import { printRemotePdf, shareRemotePdf } from '@/core/remote-pdf';
import { formatDate, money } from '@/core/format';
import { sizeSummary } from '@/core/portal';
import { sizeWord } from '@shared/sizes';
import { useTheme } from '@/hooks/use-theme';
import { Icon } from './icon';
import { Sheet, type SheetAction } from './sheet';
import { Badge, Button, Card, Screen, Section, T } from './ui';

export type DocView = Omit<PdfDoc, 'lines'> & {
  /** Tevkifatlı satış (G-33): tevkif edilen KDV ve oranı (pay/10) */
  withholding?: { amount: number; rate: number } | null;
  /** e-Fatura türü etiketi (ör. "Ticari fatura · İhraç kayıtlı · 701") */
  typeLabel?: string | null;
  /** Ek depo seçildiyse adı */
  depot?: string | null;
  /** İhraç kayıtlı: KDV gösterilir, tahsil edilmez (toplam = KDV hariç) */
  vatNotCollected?: boolean;
  /** sizes: numara dağılımı (asorti), satış detayında kalem altında gösterilir */
  lines: (PdfDoc['lines'][number] & { sizes?: Record<string, number> | null })[];
  partyHref: Href;
  status?: { label: string; tone: 'success' | 'warning' | 'neutral' | 'danger' };
  paid?: number;
  /** Carinin güncel bakiyesi (satışta ödeme durumu yerine, G-11) */
  balance?: { label: string; amount: number; currency: string; note?: string };
  /** Aynı cari için yeni belge (örn. satıştan iade) */
  followUp?: { label: string; href: Href };
  /**
   * Düzenleme ekranı ve silme adresi (stok ve cari bakiyesi sunucuda geri alınır).
   * locked: e-Belgesi gönderilmiş satış; düzenlenemez, yalnız yönetici "GİB portalında sildim" onayıyla siler (G-28b).
   */
  manage?: { editHref: Href; deletePath: string; locked?: boolean; /** Silme sorusundaki açıklama; verilmezse stok ve bakiye uyarısı */ deleteNote?: string };
  /** Sunucuda üretilen PDF (satış, alış, proforma): paylaşılır ve yazdırılır */
  pdfPath: string;
  /** Yeni kaydedildiyse (?yeni=1) en üstte gönder / yazdır kutusu */
  justSaved?: string | null;
  /** Cari kartının altına eklenen kart (örn. e-Belge) */
  extra?: ReactNode;
  /** "Diğer işlemler" menüsüne eklenen satırlar (e-posta, kopyala…) */
  menu?: SheetAction[];
  /** En üstteki asıl işler (örn. Tahsilat al) */
  primary?: ReactNode;
  /** Eylem düğmelerinin altına eklenenler (örn. proforma PDF dili) */
  actions?: ReactNode;
};

/** Satış, iade ve alış belgelerinin ortak detay görünümü */
export function DocumentView({ doc, refreshing, onRefresh }: { doc: DocView; refreshing?: boolean; onRefresh?: () => void }) {
  const c = useTheme();
  const canWrite = useCanWrite();
  const canDelete = useCanDelete();
  const [busy, setBusy] = useState<'share' | 'print' | null>(null);
  const [savedOpen, setSavedOpen] = useState(true);

  const [deleting, setDeleting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const qc = useQueryClient();

  const remove = async () => {
    if (!doc.manage) return;
    const locked = !!doc.manage.locked;
    const ok = locked
      ? await confirm(GIB_DELETE_CONFIRM.title, GIB_DELETE_CONFIRM.message, GIB_DELETE_CONFIRM.yes, true)
      : await confirm(`${doc.title} silinsin mi?`, `${doc.number} · ${money(doc.total, doc.currency)}\n${doc.manage.deleteNote ?? 'Stok ve cari bakiyesi geri alınır.'} Bu işlem geri alınamaz.`, 'Sil', true);
    if (!ok) return;
    setDeleting(true);
    try {
      await api(doc.manage.deletePath, { method: 'DELETE', query: locked ? { gibDeleted: 1 } : undefined });
      await qc.invalidateQueries();
      router.back();
      notify(`${doc.number} silindi`);
    } catch (e: any) {
      notify('Silinemedi', e?.message || '');
    } finally {
      setDeleting(false);
    }
  };

  const PDF_FAILED = 'Bağlantınızı kontrol edip yeniden deneyin.';
  const pdf = async (how: 'share' | 'print') => {
    setBusy(how);
    try { await (how === 'print' ? printRemotePdf : shareRemotePdf)(doc.pdfPath, doc.number, PDF_FAILED); }
    catch (e: any) { notify('PDF alınamadı', e?.message || ''); }
    finally { setBusy(null); }
  };

  // iOS kapanan menünün üstünde ikinci pencere açamaz: işlem menü kapandıktan sonra başlar
  const later = (a: SheetAction): SheetAction => ({ ...a, onPress: () => { setTimeout(a.onPress, 350); } });
  const menu: SheetAction[] = [
    ...(doc.menu ?? []),
    ...(doc.followUp ? [{ label: doc.followUp.label, icon: 'undo' as const, testID: 'doc-follow', onPress: () => router.push(doc.followUp!.href) }] : []),
    ...(doc.manage && !doc.manage.locked ? [{ label: 'Sil', icon: 'trash' as const, destructive: true, testID: 'doc-delete', onPress: () => { void remove(); } }] : []),
  ].map(later);

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      {doc.justSaved && savedOpen ? (
        <Card style={{ backgroundColor: c.successSoft, borderColor: c.successSoft }} testID="doc-saved">
          <View style={styles.between}>
            <T style={{ fontWeight: '700', flex: 1 }} color={c.success}>{doc.justSaved}</T>
            <Pressable onPress={() => setSavedOpen(false)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Kapat" testID="doc-saved-close"><Icon name="close" color={c.success} /></Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="WhatsApp’tan gönder" icon="share" onPress={() => { void pdf('share'); }} loading={busy === 'share'} disabled={!!busy} style={{ flex: 2.1, paddingHorizontal: 8 }} testID="doc-saved-share" />
            <Button title="Yazdır" icon="doc" variant="secondary" onPress={() => { void pdf('print'); }} loading={busy === 'print'} disabled={!!busy} style={{ flex: 1, paddingHorizontal: 8 }} testID="doc-saved-print" />
          </View>
        </Card>
      ) : null}
      <Card style={{ backgroundColor: c.strong, borderColor: c.strong }}>
        <View style={styles.between}>
          <T variant="small" color={c.strongText} style={{ opacity: 0.8 }}>{doc.title}</T>
          {doc.status ? <Badge label={doc.status.label} tone={doc.status.tone} /> : null}
        </View>
        <T variant="moneyLarge" color={c.strongText} testID="doc-view-total">{money(doc.total, doc.currency)}</T>
        <T variant="small" color={c.strongText} style={{ opacity: 0.8 }}>
          {formatDate(doc.date)}{doc.dueDate ? ` · Vade ${formatDate(doc.dueDate)}` : ''}
          {doc.paid ? ` · Ödenen ${money(doc.paid, doc.currency)}` : ''}
        </T>
      </Card>

      <Card onPress={() => router.push(doc.partyHref)}>
        <T variant="label">{doc.partyLabel}</T>
        <T style={{ fontWeight: '600' }} color={c.primary}>{doc.partyName}</T>
        {doc.balance ? (
          <View style={[styles.between, { marginTop: 6 }]} testID="doc-party-balance">
            <T variant="small">{doc.balance.label}{doc.balance.note ? ` · ${doc.balance.note}` : ''}</T>
            <T variant="money">{money(doc.balance.amount, doc.balance.currency)}</T>
          </View>
        ) : null}
      </Card>

      {canWrite ? doc.primary : null}
      {doc.extra}

      {doc.lines.length ? <Section title={`Kalemler (${doc.lines.length})`}>
        <Card style={{ gap: 0, paddingVertical: 4 }}>
          {doc.lines.map((l, i) => (
            <View key={i} style={[styles.line, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={{ fontWeight: '500' }}>{l.code ? `[${l.code}] ` : ''}{l.description}</T>
                <T variant="small">
                  {money(l.quantity, '').trim().replace(/,00$/, '')}{l.unit ? ` ${l.unit}` : ''}
                  {l.unitPrice != null ? ` × ${money(l.unitPrice, '').trim()}` : ''}
                  {l.discount ? ` · %${l.discount} isk.` : ''}
                </T>
                {l.sizes && sizeSummary(l.sizes) ? <T variant="small" testID={`doc-line-sizes-${i}`}>{sizeWord(l.unit) === 'beden' ? 'Beden' : 'Numara'}: {sizeSummary(l.sizes)}</T> : null}
              </View>
              <T variant="money">{money(l.total, '').trim()}</T>
            </View>
          ))}
        </Card>
      </Section> : null}

      <Card>
        {doc.vatRate ? (
          <>
            <Row label="Ara toplam" value={money(doc.subtotal, doc.currency)} />
            <Row label={`KDV %${doc.vatRate}`} value={money(doc.vatAmount ?? 0, doc.currency)} />
          </>
        ) : null}
        {doc.withholding && doc.withholding.amount > 0 ? (
          <Row label={`Tevkifat ${doc.withholding.rate}/10`} value={`−${money(doc.withholding.amount, doc.currency)}`} />
        ) : null}
        {doc.vatNotCollected ? <Row label="Vergiler dahil" value={money(doc.subtotal + (doc.vatAmount ?? 0), doc.currency)} /> : null}
        <Row label={(doc.withholding && doc.withholding.amount > 0) || doc.vatNotCollected ? 'Ödenecek' : 'Toplam'} value={money(doc.total, doc.currency)} strong />
      </Card>
      {doc.typeLabel ? <T variant="small">Fatura türü: {doc.typeLabel}</T> : null}
      {doc.depot ? <T variant="small" testID="doc-depot">Depo: {doc.depot}</T> : null}
      {doc.notes ? <T variant="small">Not: {doc.notes}</T> : null}

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="PDF paylaş" icon="pdf" variant="secondary" onPress={() => { void pdf('share'); }} loading={busy === 'share'} disabled={!!busy} style={{ flex: 1 }} />
        {canWrite && doc.manage && !doc.manage.locked ? (
          <Button title="Düzenle" icon="edit" variant="secondary" onPress={() => router.push(doc.manage!.editHref)} style={{ flex: 1 }} testID="doc-edit" />
        ) : null}
      </View>
      {canDelete && doc.manage?.locked ? (
        <Button title="Sil (GİB portalında silindiyse)" icon="trash" variant="danger" onPress={remove} loading={deleting} testID="doc-delete-gib" />
      ) : null}
      {canWrite ? doc.actions : null}
      {canWrite && menu.length ? (
        <>
          <Button title="Diğer işlemler" icon="menu" variant="secondary" loading={deleting} onPress={() => setMenuOpen(true)} testID="doc-more" />
          <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} title={doc.number} actions={menu} />
        </>
      ) : null}
    </Screen>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.between}>
      <T variant={strong ? 'body' : 'small'} style={strong ? { fontWeight: '700' } : undefined}>{label}</T>
      <T variant="money" style={strong ? { fontSize: 18 } : undefined}>{value}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  line: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 10 },
});
