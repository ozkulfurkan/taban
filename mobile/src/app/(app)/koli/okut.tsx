import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Stack, router } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { Button, Card, Field, ListRow, Screen, T } from '@/components/ui';
import { api, ApiError } from '@/core/api';
import { useOrderAccess } from '@/core/auth';
import { formatDate } from '@/core/format';
import { formatQty, sizeSummary } from '@/core/portal';
import { useTheme } from '@/hooks/use-theme';

type Koli = {
  id: string; barcode: string; productName: string; productCode?: string | null; color?: string | null; customerName?: string | null;
  orderId?: string | null; orderNo?: string | null; unit: string; sizes: Record<string, number>; totalQuantity: number; boxIndex: number; boxCount: number; createdAt: string;
};

// Koli barkodu okutma: kamerayla ya da numarayı yazarak kolinin içindekiler görülür
export default function KoliOkut() {
  const c = useTheme();
  const orders = useOrderAccess().incoming;
  const [perm, ask] = useCameraPermissions();
  const [koli, setKoli] = useState<Koli | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Kamera aynı barkodu saniyede birçok kez bildirir: sorgu sürerken yenisi başlamaz
  const lock = useRef(false);

  const find = async (raw: string) => {
    const barcode = raw.trim().toUpperCase();
    if (!barcode || lock.current) return;
    lock.current = true;
    setBusy(true); setError('');
    try {
      const k = await api<Koli>('/api/koli', { query: { barcode } });
      if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setKoli(k); setCode('');
      lock.current = false;
    } catch (e: any) {
      setError(e instanceof ApiError && e.status === 404 ? `${barcode} numaralı koli bulunamadı. SoleCost'tan basılan koli etiketini okutun.` : e?.message || 'Koli sorgulanamadı');
      // Yanlış barkod kadrajdayken art arda sorgulanmasın
      setTimeout(() => { lock.current = false; }, 2000);
    } finally { setBusy(false); }
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Koli okut' }} />
      <Screen>
        {koli ? (
          <>
            <Card style={{ gap: 6 }} testID="koli-result">
              <T variant="small">{koli.barcode} · Koli {koli.boxIndex}/{koli.boxCount} · {formatDate(koli.createdAt)}</T>
              <T variant="heading">{koli.productCode ? `${koli.productCode} · ` : ''}{koli.productName}</T>
              {koli.color ? <T>Renk: {koli.color}</T> : null}
              <T variant="moneyLarge">{formatQty(koli.totalQuantity, koli.unit)}</T>
              {sizeSummary(koli.sizes) ? <T testID="koli-result-sizes">{sizeSummary(koli.sizes)}</T> : null}
              {koli.customerName ? <T>Müşteri: {koli.customerName}</T> : null}
            </Card>
            {koli.orderId && orders ? (
              <Card style={{ padding: 0 }}><ListRow title={`Sipariş ${koli.orderNo ?? ''}`} subtitle="Siparişi aç" onPress={() => router.push(`/siparis/gelen/${koli.orderId}`)} testID="koli-result-order" /></Card>
            ) : null}
            <Button title="Başka koli okut" icon="barcode" onPress={() => { setKoli(null); setError(''); }} testID="koli-scan-again" />
          </>
        ) : (
          <>
            {perm?.granted ? (
              <View style={styles.camera} testID="koli-camera">
                <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['code128'] }} onBarcodeScanned={r => { void find(r.data); }} />
                <View style={[styles.frame, { borderColor: '#fff' }]} pointerEvents="none" />
              </View>
            ) : (
              <Card style={{ gap: 10 }} testID="koli-permission">
                <T style={{ fontWeight: '600' }}>Barkodu kamerayla okutun</T>
                <T variant="small">{perm && !perm.canAskAgain ? 'Kamera izni kapalı. Telefonun ayarlarından SoleCost için kamerayı açın ya da numarayı aşağıya yazın.' : 'Etiketteki barkodu okumak için kamera izni gerekir. İsterseniz numarayı aşağıya da yazabilirsiniz.'}</T>
                {perm && !perm.canAskAgain
                  ? Platform.OS === 'web' ? null : <Button title="Telefon ayarlarını aç" icon="settings" variant="secondary" onPress={() => { void Linking.openSettings(); }} testID="koli-open-settings" />
                  : <Button title="Kamerayı aç" icon="camera" onPress={() => { void ask(); }} testID="koli-ask-camera" />}
              </Card>
            )}
            {perm?.granted ? <T variant="small" style={{ textAlign: 'center' }}>Koli etiketindeki barkodu çerçeveye getirin.</T> : null}
            {error ? <T color={c.danger} testID="koli-scan-error">{error}</T> : null}
            <Field label="Barkod numarası" value={code} onChangeText={t => { setCode(t); setError(''); }} placeholder="K261224-0001" autoCapitalize="characters" autoCorrect={false}
              returnKeyType="search" onSubmitEditing={() => { void find(code); }} testID="koli-code" />
            <Button title="Koliyi göster" icon="search" variant="secondary" onPress={() => { void find(code); }} loading={busy} disabled={!code.trim()} testID="koli-find" />
          </>
        )}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  camera: { height: 280, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  frame: { width: '86%', height: 110, borderWidth: 2, borderRadius: 12 },
});
