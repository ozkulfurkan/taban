import { Stack, router, useLocalSearchParams } from 'expo-router';

import { NewDocument } from '@/components/new-document';
import { ErrorState, Loading } from '@/components/ui';
import { proformaEdit, proformaTerms, type ProformaDetail } from '@/core/proforma';
import { useApi } from '@/core/query';

export default function EditProforma() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useApi<ProformaDetail>(`/api/proformas/${id}`);
  if (q.isLoading) return <><Stack.Screen options={{ title: 'Proformayı Düzenle' }} /><Loading /></>;
  if (!q.data || q.data.invoiceId) return <><Stack.Screen options={{ title: 'Proformayı Düzenle' }} /><ErrorState message={q.data ? 'Bu proforma satışa çevrildi; değiştirilemez.' : (q.error as Error)?.message || 'Proforma bulunamadı'} /></>;
  return <NewDocument key={id} kind="sale" proforma={proformaTerms(q.data)} edit={proformaEdit(q.data)} onSaved={() => router.back()} />;
}
