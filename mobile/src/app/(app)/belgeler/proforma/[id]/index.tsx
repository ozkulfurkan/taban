import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DocumentView } from '@/components/document-view';
import { Button, Card, ErrorState, Loading, T } from '@/components/ui';
import { useCanWrite } from '@/core/auth';
import { notify } from '@/core/dialog';
import { sendDocMail } from '@/core/doc-mail';
import { formatDate } from '@/core/format';
import type { ProformaDetail } from '@/core/proforma';
import { useApi } from '@/core/query';
import { shareRemotePdf } from '@/core/remote-pdf';
import { PROFORMA_STATE_LABEL, proformaState, type ProformaLang } from '@shared/proforma';

const TONE = { OPEN: 'neutral', EXPIRED: 'warning', CONVERTED: 'success' } as const;

// Proforma detayı: PDF (Türkçe / İngilizce) paylaşma, e-postalama, satışa çevirme
export default function ProformaScreen() {
  const { id, yeni } = useLocalSearchParams<{ id: string; yeni?: string }>();
  const canWrite = useCanWrite();
  const q = useApi<ProformaDetail>(`/api/proformas/${id}`);
  const [sharing, setSharing] = useState(false);
  const [mailing, setMailing] = useState(false);
  if (q.isLoading) return <><Stack.Screen options={{ title: 'Proforma' }} /><Loading /></>;
  if (q.error || !q.data) return <><Stack.Screen options={{ title: 'Proforma' }} /><ErrorState message={(q.error as Error)?.message || 'Proforma bulunamadı'} onRetry={() => { void q.refetch(); }} /></>;
  const p = q.data;
  const state = proformaState(p);
  // Belge kendi dilinde paylaşılır; diğer dil ayrı düğmede (iOS, kapanan menünün üstünde paylaşım penceresi açamayabilir)
  const other: ProformaLang = p.language === 'en' ? 'tr' : 'en';
  const share = (lang: ProformaLang) =>
    shareRemotePdf(`/api/proformas/${p.id}/pdf?lang=${lang}`, lang === 'en' ? `${p.no}-EN` : p.no, 'PDF alınamadı. Bağlantınızı kontrol edip yeniden deneyin.');
  const shareOther = async () => {
    setSharing(true);
    try { await share(other); } catch (e: any) { notify('PDF paylaşılamadı', e?.message || ''); } finally { setSharing(false); }
  };
  const mail = async () => {
    setMailing(true);
    try { await sendDocMail({ path: `/api/proformas/${p.id}/mail`, what: `${p.no} numaralı proforma`, email: p.customer.email }); } finally { setMailing(false); }
  };
  const terms = ([['Geçerlilik', p.validUntil ? formatDate(p.validUntil) : ''], ['Ödeme', p.paymentTerms], ['Teslim', p.deliveryTerms], ['Belge dili', p.language === 'en' ? 'İngilizce' : 'Türkçe']] as const).filter(([, v]) => v);
  return (
    <>
      <Stack.Screen options={{ title: p.no }} />
      <DocumentView
        refreshing={q.isRefetching}
        onRefresh={() => { void q.refetch(); }}
        doc={{
          title: 'Proforma Fatura', number: p.no, date: p.date, partyLabel: 'Müşteri', partyName: p.customer.name, partyHref: `/cariler/customer/${p.customer.id}`,
          currency: p.currency, status: { label: PROFORMA_STATE_LABEL[state], tone: TONE[state] },
          lines: p.items.map(i => ({ code: i.code, description: i.description, quantity: i.quantity, unit: i.unit ?? undefined, unitPrice: i.unitPrice, discount: i.discount || undefined, total: i.total, sizes: i.sizes })),
          subtotal: p.subtotal, vatRate: p.vatRate, vatAmount: p.vatAmount, total: p.total, notes: p.notes,
          extra: (
            <>
              {p.invoice ? (
                <Button title={`${p.invoice.invoiceNo} satışını aç`} icon="doc" testID="proforma-sale" onPress={() => router.push(`/belgeler/satis/${p.invoice!.id}`)} />
              ) : canWrite ? (
                <Button title="Satışa çevir" icon="transfer" testID="proforma-convert" onPress={() => router.push(`/belgeler/proforma/${p.id}/cevir`)} />
              ) : null}
              {p.invoice ? null : <T variant="small">Bakiyeye ve stoğa yansımaz. Satışa çevirince yansır.</T>}
              <Card>
                {terms.map(([k, v]) => <T key={k}><T variant="small">{k}: </T>{v}</T>)}
              </Card>
            </>
          ),
          pdfPath: `/api/proformas/${p.id}/pdf?lang=${p.language === 'en' ? 'en' : 'tr'}`,
          justSaved: yeni ? 'Proforma kaydedildi' : null,
          manage: p.invoice ? undefined : { editHref: `/belgeler/proforma/${p.id}/duzenle`, deletePath: `/api/proformas/${p.id}`, deleteNote: 'Bakiye ve stok etkilenmez.' },
          actions: (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title={other === 'en' ? 'İngilizce PDF' : 'Türkçe PDF'} icon="pdf" variant="secondary" style={{ flex: 1 }} testID="proforma-pdf-other" loading={sharing} onPress={() => { void shareOther(); }} />
              <Button title="E-postala" icon="mail" variant="secondary" style={{ flex: 1 }} testID="proforma-email" loading={mailing} onPress={() => { void mail(); }} />
            </View>
          ),
        }}
      />
    </>
  );
}
