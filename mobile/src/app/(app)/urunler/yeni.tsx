import { useQueryClient } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Picker } from '@/components/picker';
import { Toggle } from '@/components/toggle';
import { UnitField, UnitPicker } from '@/components/unit-picker';
import { ProductImageField } from '@/components/product-image';
import { uploadProductImage, type PickedImage } from '@/core/product-image';
import { Button, Card, Field, ListRow, Screen, Segmented, T } from '@/components/ui';
import { formatAmountInput, parseAmountInput } from '@/core/amount';
import { api } from '@/core/api';
import { useProfile } from '@/core/auth';
import { notify } from '@/core/dialog';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { isPairUnit } from '@shared/order-units';
import { canBeSized, cleanSizeList, defaultSizes, isSized } from '@shared/sizes';

const CURRENCIES = ['TRY', 'USD', 'EUR'] as const;
type Category = { id: string; name: string };

// Yeni ürün (web /products/new ile aynı alanlar ve uç). Reçete/maliyet /maliyet ekranından girilir.
export default function NewProduct() {
  const c = useTheme();
  const qc = useQueryClient();
  const profile = useProfile();
  const { units, productOptions: options } = profile;
  const isMaterial = profile.calculator;
  const categories = useApi<Category[]>('/api/product-categories');

  const [f, setF] = useState({ name: '', code: '', unit: profile.defaultUnit, unitPrice: '', currency: 'TRY', stock: '', description: '', sizes: '' });
  // Taban ve hammaddeci dışındaki tiplerde: bedenli ürün (boş = birime göre) ve stok takibi
  const [sized, setSized] = useState<boolean | null>(null);
  const [trackStock, setTrackStock] = useState(true);
  const [pickUnit, setPickUnit] = useState(false);
  const showSizes = options && isSized({ unit: f.unit, sized });
  const [category, setCategory] = useState<Category | null>(null);
  const [photo, setPhoto] = useState<PickedImage | null>(null);
  const [pickCategory, setPickCategory] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF(s => ({ ...s, [k]: v }));

  const save = async () => {
    setError('');
    if (!f.name.trim()) return setError('Ürün adını girin.');
    setSaving(true);
    try {
      const p = await api<{ id: string; name: string }>('/api/products', {
        method: 'POST',
        body: {
          name: f.name.trim(), code: f.code.trim(), unit: f.unit, currency: f.currency,
          unitPrice: parseAmountInput(f.unitPrice), stock: trackStock ? parseAmountInput(f.stock) : 0,
          description: f.description.trim(), categoryId: category?.id ?? null,
          ...(options ? { sized, trackStock, sizes: showSizes ? cleanSizeList(f.sizes) : [] } : {}),
        },
      });
      let photoFailed = '';
      if (photo) await uploadProductImage(p.id, photo.base64).catch((e: any) => { photoFailed = e?.message || ''; });
      await qc.invalidateQueries();
      router.replace(`/stok/product/${p.id}`);
      if (photoFailed) notify('Fotoğraf yüklenemedi', `Ürün kaydedildi; fotoğrafı ürün sayfasından tekrar ekleyebilirsiniz. ${photoFailed}`);
      else notify('Ürün eklendi', p.name);
    } catch (e: any) {
      setError(e?.message || 'Kaydedilemedi');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Yeni ürün' }} />
      <Screen>
        <ProductImageField localUri={photo?.uri} onPicked={setPhoto} onRemove={() => setPhoto(null)} />
        <Field label="Ürün adı *" value={f.name} onChangeText={set('name')}
          placeholder={isMaterial ? 'örn. PU Sistem 60 Shore' : options ? `örn. ${profile.examples.name}` : 'örn. Klasik Erkek Taban'} testID="product-name" />
        <Field label="Ürün kodu" value={f.code} onChangeText={set('code')} autoCapitalize="characters" placeholder={options ? `örn. ${profile.examples.code}` : 'örn. TB-101'} testID="product-code" />

        {options ? <UnitField value={f.unit} onPress={() => setPickUnit(true)} testID="product-unit" /> : (
          <View style={{ gap: 6 }}>
            <T variant="label">Birim</T>
            <Segmented value={f.unit} onChange={set('unit')} options={units.map(u => ({ value: u, label: u }))} />
          </View>
        )}

        <Field label={`Satış fiyatı (${f.unit} başına)`} value={f.unitPrice} onChangeText={v => set('unitPrice')(formatAmountInput(v))}
          keyboardType="decimal-pad" placeholder="0,00" testID="product-price" />
        <Segmented value={f.currency} onChange={set('currency')} options={CURRENCIES.map(x => ({ value: x, label: x }))} />

        {options && canBeSized(f.unit) ? (
          <Toggle label="Bedenli ürün" sub="Siparişte miktar beden beden girilir (S, M, L, 38, 40…). Stok ürün toplamında tutulur."
            value={showSizes} onChange={setSized} testID="product-sized" />
        ) : null}
        {showSizes ? (
          <Field label={isPairUnit(f.unit) ? 'Numaralar' : 'Bedenler'} value={f.sizes} onChangeText={set('sizes')} autoCapitalize="characters"
            placeholder={`Boş bırakılırsa ${defaultSizes(f.unit)[0]}–${defaultSizes(f.unit).at(-1)}`} testID="product-sizes" />
        ) : null}
        {options ? (
          <Toggle label="Stok takibi" sub="Danışmanlık, montaj, nakliye gibi hizmet kalemlerinde kapatın."
            value={trackStock} onChange={setTrackStock} testID="product-track-stock" />
        ) : null}

        {trackStock ? <Field label={`Açılış stoğu (${f.unit})`} value={f.stock} onChangeText={v => set('stock')(formatAmountInput(v, 3))}
          keyboardType="decimal-pad" placeholder="0" testID="product-stock" /> : null}

        <View style={{ gap: 6 }}>
          <T variant="label">Kategori</T>
          <Card style={{ padding: 0, gap: 0 }}>
            <ListRow title={category?.name ?? 'Kategori seçin (isteğe bağlı)'} onPress={() => setPickCategory(true)} testID="product-category" />
          </Card>
          {category ? <Button title="Kategoriyi kaldır" variant="ghost" onPress={() => setCategory(null)} /> : null}
        </View>

        <Field label="Açıklama" value={f.description} onChangeText={set('description')} multiline style={{ minHeight: 60, paddingTop: 12 }} />
        {profile.recipe ? <T variant="small">Reçete ({options ? 'hammadde, miktar' : 'hammadde, gramaj'}) ve kâr için Ana sayfa → Maliyet Hesaplama&apos;yı kullanın; ürün oradan da oluşturulabilir.</T> : null}
        {error ? <T color={c.danger} testID="product-error">{error}</T> : null}
        <Button title="Kaydet" onPress={save} loading={saving} testID="product-save" />
      </Screen>
      <UnitPicker visible={pickUnit} units={units} onPick={set('unit')} onClose={() => setPickUnit(false)} />
      <Picker
        visible={pickCategory}
        title="Kategori"
        loading={categories.isLoading}
        items={(categories.data ?? []).map(x => ({ id: x.id, title: x.name }))}
        emptyText="Kategori yok. Kategorileri web'de Ürünler sayfasından ekleyebilirsiniz."
        onPick={id => { setCategory(categories.data?.find(x => x.id === id) ?? null); setPickCategory(false); }}
        onClose={() => setPickCategory(false)}
      />
    </>
  );
}
