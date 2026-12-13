import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { notify } from '@/core/dialog';
import { EDOC_KIND, EDOC_STATUS, edocTone, hasPdf, isLocked, type EDoc } from '@/core/einvoice';
import { formatDate } from '@/core/format';
import { shareRemotePdf } from '@/core/remote-pdf';
import { useTheme } from '@/hooks/use-theme';
import { Badge, Button, Card, T } from './ui';

/** Satış / sevk fişi e-Belge kartı: tür, belge no, durum, PDF (G-28a). Gönderim web'den yapılır. */
export function EDocCard({ doc, showLock = true }: { doc: EDoc; showLock?: boolean }) {
  const c = useTheme();
  const [busy, setBusy] = useState(false);
  const pdf = async () => {
    setBusy(true);
    try { await shareRemotePdf(`/api/einvoice/${doc.id}/pdf`, doc.documentNo || 'e-belge'); }
    catch (e: any) { notify('PDF açılamadı', e?.message || ''); }
    finally { setBusy(false); }
  };
  return (
    <Card testID="edoc-card">
      <View style={styles.between}>
        <T variant="label">{EDOC_KIND[doc.kind] ?? 'e-Belge'}</T>
        <Badge label={EDOC_STATUS[doc.status] ?? doc.status} tone={edocTone(doc.status)} />
      </View>
      {doc.documentNo ? <T style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }} testID="edoc-no">{doc.documentNo}</T> : null}
      {doc.sentAt ? <T variant="small">Gönderim {formatDate(doc.sentAt)}</T> : null}
      {doc.message && doc.status !== 'SENT' && doc.status !== 'ACCEPTED' ? <T variant="small" color={c.textSecondary}>{doc.message}</T> : null}
      {showLock && isLocked(doc) ? <T variant="small" color={c.textSecondary}>{doc.kind === 'EIRSALIYE' ? 'e-İrsaliyesi gönderilen sevk fişi düzenlenemez.' : 'e-Belgesi gönderilen satış düzenlenemez.'}</T> : null}
      {hasPdf(doc) ? <Button title={doc.kind === 'EIRSALIYE' ? 'e-İrsaliye PDF' : 'e-Belge PDF'} icon="pdf" variant="secondary" onPress={pdf} loading={busy} testID="edoc-pdf" /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
