import { Pressable, StyleSheet, View } from 'react-native';

import { useDepots, MAIN_NAME, type Depot } from '@/core/depots';
import { useTheme } from '@/hooks/use-theme';
import { T } from './ui';

/** Tek seçimli düğme sırası (sığmazsa alt satıra iner) */
export function Chips<V extends string>({ label, value, options, onChange, testID }: {
  label?: string; value: V; options: { value: V; label: string }[]; onChange: (v: V) => void; testID?: string;
}) {
  const c = useTheme();
  return (
    <View style={{ gap: 8 }} testID={testID} accessibilityRole="radiogroup">
      {label ? <T variant="label">{label}</T> : null}
      <View style={styles.row}>
        {options.map(o => {
          const on = o.value === value;
          return (
            <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="radio" accessibilityState={{ selected: on }}
              testID={testID ? `${testID}-${o.value || 'none'}` : undefined}
              style={[styles.chip, { borderColor: on ? c.primary : c.border, backgroundColor: on ? c.primarySoft : c.card }]}>
              <T color={on ? c.primary : c.text} style={{ fontWeight: '600' }}>{o.label}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Depo seçimi. Ek depo açılmadıysa görünmez; boş değer Ana Depo. current: kayıtta seçili, sonradan kapatılmış depo */
export function DepotChips({ label, value, onChange, current, testID = 'depot' }: {
  label: string; value: string; onChange: (id: string) => void; current?: Depot | null; testID?: string;
}) {
  const open = useDepots();
  const depots = current && !open.some(d => d.id === current.id) ? [...open, current] : open;
  if (!depots.length) return null;
  return <Chips label={label} value={value} onChange={onChange} testID={testID} options={[{ value: '', label: MAIN_NAME }, ...depots.map(d => ({ value: d.id, label: d.name }))]} />;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9 },
});
