import { Stack, useLocalSearchParams } from 'expo-router';

import { MixCostForm } from '@/components/cost-mix-form';
import { SoleCostForm } from '@/components/cost-sole-form';
import { useProfile } from '@/core/auth';

// /maliyet/yeni ya da kayıtlı hesap: hammaddecide kg maliyeti (karışım), tabancıda çift maliyeti (ürün)
export default function CostDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const material = useProfile().calculator;
  const recordId = id === 'yeni' ? undefined : id;
  return (
    <>
      <Stack.Screen options={{ title: 'Maliyet' }} />
      {material ? <MixCostForm key={id} id={recordId} /> : <SoleCostForm key={id} id={recordId} />}
    </>
  );
}
