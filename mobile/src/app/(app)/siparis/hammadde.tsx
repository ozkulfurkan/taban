import { Stack, router } from 'expo-router';

import { Card, Empty, ErrorState, ListRow, Loading, Screen, T } from '@/components/ui';
import { useLinks } from '@/core/network';

// Yeni hammadde siparişi: SoleCost'ta bağlı (onaylı) tedarikçi seçilir, kataloğundan sipariş verilir (fiyatsız).
// Tedarikçi sayfasına (bakiye, ekstre) girme yetkisi olmayan kullanıcılar (ör. usta) da buradan sipariş verir. Web: /verilen-siparisler/yeni
export default function HammaddeSiparisi() {
  const links = useLinks();
  const active = (links.data?.asBuyer ?? []).filter(l => l.status === 'ACTIVE');
  return (
    <>
      <Stack.Screen options={{ title: 'Yeni hammadde siparişi' }} />
      {links.isLoading ? <Loading /> : links.error ? (
        <ErrorState message={(links.error as Error).message} onRetry={() => { void links.refetch(); }} />
      ) : (
        <Screen refreshing={links.isRefetching} onRefresh={() => { void links.refetch(); }}>
          <T variant="small">Sipariş vereceğiniz tedarikçiyi seçin.</T>
          {active.length === 0 ? (
            <Empty message="SoleCost'ta bağlı tedarikçiniz yok. Firma yöneticiniz tedarikçi sayfasından bağlantı isteği gönderebilir." />
          ) : (
            <Card style={{ padding: 0, gap: 0 }} testID="material-suppliers">
              {active.map(l => (
                <ListRow
                  key={l.id}
                  title={l.sellerCompany.name}
                  onPress={() => router.replace(`/siparis/ver?linkId=${l.id}&name=${encodeURIComponent(l.sellerCompany.name)}`)}
                  testID={`material-supplier-${l.id}`}
                />
              ))}
            </Card>
          )}
        </Screen>
      )}
    </>
  );
}
