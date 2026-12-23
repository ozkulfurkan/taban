import { Stack, useLocalSearchParams } from 'expo-router';

import { MixCostForm } from '@/components/cost-mix-form';
import { SoleCostForm } from '@/components/cost-sole-form';
import { useAuth } from '@/core/auth';

// /maliyet/yeni ya da kayıtlı hesap: hammaddecide kg maliyeti (karışım), tabancıda çift maliyeti (ürün)
export default function CostDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const material = user?.type === 'staff' && user.companyType === 'MATERIAL_SUPPLIER';
  const recordId = id === 'yeni' ? undefined : id;
  return (
    <>
      <Stack.Screen options={{ title: 'Maliyet' }} />
      {material ? <MixCostForm key={id} id={recordId} /> : <SoleCostForm key={id} id={recordId} />}
    </>
  );
}
