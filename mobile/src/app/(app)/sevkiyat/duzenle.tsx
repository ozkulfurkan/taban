import { Stack, useLocalSearchParams } from 'expo-router';

import { DispatchForm } from '@/components/dispatch-form';

// Sevk fişi düzenleme: kaydedince eski sevkiyat ve satış geri alınıp fiş aynı numarayla yeniden yazılır
export default function SevkFisiDuzenle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <Stack.Screen options={{ title: 'Sevk fişi düzenle' }} />
      <DispatchForm editId={id} />
    </>
  );
}
