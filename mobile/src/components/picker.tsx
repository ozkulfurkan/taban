import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { matchesText } from '@shared/search';
import { Icon } from './icon';
import { Empty, ListRow, Loading, T } from './ui';
import { useT } from '@/core/i18n';

export type PickerItem = { id: string; title: string; subtitle?: string; right?: string; search?: string };

/** Arama kutusu + liste (ekrana gömülü kullanılabilir; Picker bunu tam ekran pencerede gösterir) */
export function PickerList({ title, items, loading, onPick, emptyText: emptyProp, autoFocus = true, placeholder: placeholderProp, testID = 'picker-search' }: {
  title: string; items: PickerItem[]; loading?: boolean; onPick: (id: string) => void; emptyText?: string;
  autoFocus?: boolean; placeholder?: string; testID?: string;
}) {
  const t = useT();
  const emptyText = emptyProp ?? t('Kayıt yok.');
  const placeholder = placeholderProp ?? t('Ara');
  const c = useTheme();
  const [q, setQ] = useState('');
  const shown = useMemo(
    () => (q.trim() ? items.filter(i => matchesText(`${i.title} ${i.subtitle ?? ''} ${i.search ?? ''}`, q.trim())) : items).slice(0, 300),
    [items, q],
  );
  return (
    <>
      <View style={[styles.search, { backgroundColor: c.card, borderColor: c.border }]}>
        <Icon name="search" size={18} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={placeholder}
          placeholderTextColor={c.textMuted}
          autoFocus={autoFocus}
          autoCorrect={false}
          returnKeyType="search"
          style={{ flex: 1, color: c.text, fontSize: 16, paddingVertical: 10 }}
          accessibilityLabel={t('{x} ara', { x: title })}
          testID={testID}
        />
        {q ? (
          <Pressable onPress={() => setQ('')} accessibilityRole="button" accessibilityLabel={t('Aramayı temizle')} hitSlop={10}>
            <Icon name="close" size={18} />
          </Pressable>
        ) : null}
      </View>
      {/* Klavye açıkken listenin son satırları da klavyenin üstüne kaydırılabilir */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      {loading ? <Loading /> : (
        <FlatList
          data={shown}
          keyExtractor={i => i.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListEmptyComponent={<Empty message={q ? t('Aramaya uyan kayıt yok.') : emptyText} />}
          renderItem={({ item }) => (
            <View style={{ backgroundColor: c.card }}>
              <ListRow title={item.title} subtitle={item.subtitle} right={item.right} onPress={() => { setQ(''); onPick(item.id); }} testID={`pick-${item.id}`} />
            </View>
          )}
        />
      )}
      </KeyboardAvoidingView>
    </>
  );
}

/** Tam ekran arama listesi (cari, ürün, hammadde seçimi) */
export function Picker({ visible, title, items, loading, onPick, onClose, emptyText: emptyProp }: {
  visible: boolean; title: string; items: PickerItem[]; loading?: boolean;
  onPick: (id: string) => void; onClose: () => void; emptyText?: string;
}) {
  const t = useT();
  const emptyText = emptyProp ?? t('Kayıt yok.');
  const c = useTheme();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.background }} edges={['top', 'bottom']}>
        <View style={styles.head}>
          <T variant="heading" style={{ flex: 1 }}>{title}</T>
          <Pressable onPress={onClose} accessibilityRole="button" hitSlop={12}>
            <T color={c.primary}>{t('Kapat')}</T>
          </Pressable>
        </View>
        <PickerList title={title} items={items} loading={loading} onPick={onPick} emptyText={emptyText} />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', padding: Spacing.three, gap: Spacing.two },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: Spacing.three, marginBottom: Spacing.two,
    paddingHorizontal: 12, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth,
  },
});
