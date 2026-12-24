import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { T } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { joinPartColors, splitPartColors } from '@shared/part-colors';
import { useT } from '@/core/i18n';

// Renk seçimi (web ile aynı): ürün kartındaki renkler tek dokunuşla seçilir, listede olmayan renk yazılabilir.
// Ürün birden çok parçalıysa her parça için ayrı renk seçilir; değer "1.RENK: Siyah / 2.RENK: Beyaz" metnidir.
// Bileşen başlangıç değerinden sonra kendi durumunu tutar; ürün değişince üst bileşen `key` ile sıfırlar.
export function PartColorPicker({ colors, slots, initial = '', onChange, testID, optional }: {
  colors: string[]; slots: string[]; initial?: string; onChange: (v: string) => void; testID: string; optional?: boolean;
}) {
  const t = useT();
  const c = useTheme();
  const [vals, setVals] = useState<string[]>(() => splitPartColors(initial, slots));
  const rows = slots.length ? slots : [''];
  const setAt = (i: number, v: string) => {
    const next = rows.map((_, n) => (n === i ? v : vals[n] ?? ''));
    setVals(next);
    onChange(joinPartColors(slots, next));
  };
  const id = (i: number) => (slots.length ? `${testID}-${i}` : testID);

  return (
    <View style={{ gap: 10 }} testID={`${testID}-box`}>
      <T variant="label">{slots.length > 1 ? t('Renk (her parça için)') : optional ? t('Renk (isteğe bağlı)') : t('Renk')}</T>
      {rows.map((slot, i) => {
        const cur = vals[i] ?? '';
        return (
          <View key={slot || i} style={{ gap: 6 }}>
            {slot ? <T variant="small" style={{ fontWeight: '700' }} testID={`${id(i)}-label`}>{slot}</T> : null}
            {colors.length ? (
              <View style={styles.chips}>
                {colors.map(col => {
                  const on = cur === col;
                  return (
                    <Pressable key={col} onPress={() => setAt(i, on ? '' : col)} accessibilityRole="button" accessibilityState={{ selected: on }}
                      testID={`${id(i)}-${col}`}
                      style={[styles.chip, { borderColor: on ? c.primary : c.border, backgroundColor: on ? c.primary : c.card }]}>
                      <T color={on ? '#fff' : c.text} style={{ fontWeight: '600' }}>{col}</T>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            <TextInput value={colors.includes(cur) ? '' : cur} onChangeText={v => setAt(i, v)} maxLength={60}
              placeholder={colors.length ? t('Başka renk') : t('Renk yazın (ör. Siyah)')} placeholderTextColor={c.textMuted}
              accessibilityLabel={slot ? t('{x} renk', { x: slot }) : t('Renk')} testID={`${id(i)}-other`}
              style={[styles.input, { color: c.text, backgroundColor: c.card, borderColor: c.border }]} />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1.5 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
});
