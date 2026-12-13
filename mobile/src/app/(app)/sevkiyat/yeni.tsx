import { Stack, useLocalSearchParams } from 'expo-router';

import { DispatchForm } from '@/components/dispatch-form';

// Yeni sevk fişi: ?orderId= (siparişten "Sevk et") ya da ?customerId= (sevke hazır müşteri)
export default function YeniSevkFisi() {
  const { orderId, customerId } = useLocalSearchParams<{ orderId?: string; customerId?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: 'Yeni sevk fişi' }} />
      <DispatchForm orderId={orderId || undefined} customerId={customerId || undefined} />
    </>
  );
}
