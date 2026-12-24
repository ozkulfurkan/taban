import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { NewDocument, type DocPrefill } from '@/components/new-document';
import { ErrorState, Loading } from '@/components/ui';
import { proformaLines, type ProformaDetail } from '@/core/proforma';
import { useApi } from '@/core/query';

// Satışa çevirme: satış ekranı proformanın kalemleriyle dolu açılır; kaydedince bakiyeye ve stoğa yansır
export default function ConvertProforma() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useApi<ProformaDetail>(`/api/proformas/${id}`);
  // İlk okunan kayıtla çalışılır: satış kaydedilince veri tazelenir ve invoiceId dolar, form o sırada kapanmasın
  const [p, setP] = useState<ProformaDetail | null>(null);
  if (!p && q.data) setP(q.data);
  const prefill = useMemo<DocPrefill | null>(() => (p ? {
    proformaId: p.id, vatRate: p.vatRate, notes: p.notes ?? '', lines: proformaLines(p.items),
    notice: `${p.no} proformasından geldi. Miktar ve fiyatları değiştirebilirsiniz; kaydedince bakiyeye ve stoğa yansır.`,
  } : null), [p]);
  if (q.isLoading || (!p && q.data)) return <><Stack.Screen options={{ title: 'Satışa Çevir' }} /><Loading /></>;
  if (!p || !prefill || p.invoiceId) return <><Stack.Screen options={{ title: 'Satışa Çevir' }} />{p?.invoiceId ? <ErrorState message="Bu proforma zaten satışa çevrildi." /> : <ErrorState message={(q.error as Error)?.message || 'Proforma bulunamadı'} />}</>;
  return <NewDocument key={id} kind="sale" initialPartyId={p.customerId} prefill={prefill} onSaved={d => router.replace(`/belgeler/satis/${d.id}?yeni=1`)} />;
}
