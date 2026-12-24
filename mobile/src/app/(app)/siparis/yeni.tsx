import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { OrderCatalog } from '@/components/order-catalog';
import { RiskNote, useCustomerRisk } from '@/components/customer-insights';
import { PickerList } from '@/components/picker';
import { ErrorState, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/core/api';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';

type Customer = { id: string; name: string; currency?: string };

// Portal dışından (telefon, e-posta, yüz yüze) gelen siparişi personel girer:
// önce müşteri seçilir (ekranın kendisinde arama kutusu; üstteki geri tuşu her zaman çalışır), sonra firmanın kendi ürünlerinden sepet oluşturulur (çift: beden asortisi, kg/metre: miktar).
export default function NewIncomingOrder() {
  const c = useTheme();
  const params = useLocalSearchParams<{ customerId?: string; sample?: string }>();
  const [customerId, setCustomerId] = useState<string | null>(params.customerId ?? null);
  const customers = useApi<Customer[]>('/api/customers', { minimal: 'true' });
  const customer = customers.data?.find(x => x.id === customerId) ?? null;
  const risk = useCustomerRisk(customerId);

  if (!customerId) {
    return (
      <>
        <Stack.Screen options={{ title: 'Yeni sipariş' }} />
        <View style={{ flex: 1, backgroundColor: c.background }} testID="order-customer-step">
          <T variant="heading" style={{ paddingHorizontal: Spacing.three, paddingTop: Spacing.three, paddingBottom: Spacing.two }}>
            Sipariş hangi müşteriden?
          </T>
          {customers.error ? (
            <ErrorState message={(customers.error as Error).message} onRetry={() => { void customers.refetch(); }} />
          ) : (
            <PickerList
              title="Müşteri"
              placeholder="Müşteri ara"
              testID="order-customer-search"
              autoFocus={false}
              items={(customers.data ?? []).map(x => ({ id: x.id, title: x.name, right: x.currency }))}
              loading={customers.isLoading}
              onPick={setCustomerId}
              emptyText="Henüz müşteri yok. Önce Cariler'den müşteri ekleyin."
            />
          )}
        </View>
      </>
    );
  }

  return (
    <OrderCatalog
      title={customer ? `${customer.name} · Sipariş` : 'Yeni sipariş'}
      catalogUrl="/api/products"
      ownCatalog
      orderUrl="/api/orders"
      extraBody={{ customerId }}
      ordersKey="/api/orders"
      // A-8: kayıttan sonra detayda "Üretim çıktısı al / Yeni sipariş" kısa yolları
      detailHref={id => `/siparis/gelen/${id}?yeni=1`}
      lastOrderUrl={`/api/orders?customerId=${encodeURIComponent(customerId)}&limit=1`}
      draftKey={`firma-${customerId}`}
      recentUrl={`/api/customers/${encodeURIComponent(customerId)}/recent-products`}
      notice={<RiskNote risk={risk} testID="order-risk" />}
      sentTitle="Sipariş kaydedildi"
      onCreated={params.sample
        ? orderId => api(`/api/samples/${params.sample}/status`, { method: 'POST', body: { action: 'order', orderId } })
        : undefined}
    />
  );
}
