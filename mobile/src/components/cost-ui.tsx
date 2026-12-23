import { Stack, useNavigation, usePreventRemove } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAnimatedNumber } from '@/components/cost-visual';
import { Icon } from '@/components/icon';
import { Field, Screen, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { formatAmountInput } from '@/core/amount';
import { afterDialog, confirm } from '@/core/dialog';
import { useTheme } from '@/hooks/use-theme';

export const CURRENCIES = ['TRY', 'USD', 'EUR'] as const;
const NEXT: Record<string, string> = { TRY: 'USD', USD: 'EUR', EUR: 'TRY' };

export const num = (n: number, d = 2) => (Number.isFinite(n) ? n : 0).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });

/** Ondalıklı sayı alanı (Türkçe virgül, 4 hane) */
export function NumField({ label, value, onChange, testID }: { label: string; value: string; onChange: (v: string) => void; testID?: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Field label={label} value={value} onChangeText={v => onChange(formatAmountInput(v, 4))} keyboardType="decimal-pad" placeholder="0" testID={testID} selectTextOnFocus />
    </View>
  );
}

/** Döviz düğmesi: dokundukça TL → USD → EUR */
export function CurrencyButton({ value, onChange, name, testID }: { value: string; onChange: (v: string) => void; name: string; testID?: string }) {
  const c = useTheme();
  return (
    <Pressable onPress={() => onChange(NEXT[value] ?? 'TRY')} accessibilityRole="button" accessibilityLabel={`${name}: ${value}`} accessibilityHint="Değiştirmek için dokunun" testID={testID}
      style={[styles.cur, { borderColor: c.border, backgroundColor: c.primarySoft }]}>
      <T color={c.primary} style={{ fontWeight: '700' }}>{value === 'TRY' ? 'TL' : value}</T>
      <Icon name="transfer" size={13} color={c.primary} />
    </Pressable>
  );
}

export function RemoveButton({ onPress, label, testID }: { onPress: () => void; label: string; testID?: string }) {
  const c = useTheme();
  return <Pressable onPress={onPress} hitSlop={12} accessibilityRole="button" accessibilityLabel={label} testID={testID}><Icon name="trash" size={18} color={c.danger} /></Pressable>;
}

/** Hesap sayfası: sonuç şeridi hep üstte kalır; klavye açıkken de maliyetin değiştiği görülür */
export function CostPage({ title, dirty, main, sub, children, headerRight }: {
  title: string; dirty: boolean; main: { label: string; value: number; decimals: number; suffix: string };
  sub: { label: string; text: string }; children: ReactNode; headerRight?: () => ReactNode;
}) {
  const c = useTheme();
  const shown = useAnimatedNumber(main.value);
  useUnsavedGuard(dirty);
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <Stack.Screen options={{ title, headerRight }} />
      <View style={[styles.strip, { backgroundColor: c.strong }]}>
        <View style={{ flex: 1.2, minWidth: 0 }}>
          <T variant="small" color={c.strongMuted}>{main.label}</T>
          <T variant="moneyLarge" color={c.strongText} fit testID="cost-total">{num(shown, main.decimals)}{main.suffix}</T>
        </View>
        <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-end' }}>
          <T variant="small" color={c.strongMuted} numberOfLines={1}>{sub.label}</T>
          <T variant="money" color={c.strongText} fit testID="cost-sub">{sub.text}</T>
        </View>
      </View>
      <View style={{ flex: 1 }}><Screen>{children}</Screen></View>
    </View>
  );
}

/** Kaydedilmemiş değişiklikle geri dönülürse sorar (iOS geri kaydırma dahil) */
function useUnsavedGuard(dirty: boolean) {
  const nav = useNavigation();
  const [leaving, setLeaving] = useState(false);
  usePreventRemove(dirty && !leaving, ({ data }) => {
    void confirm('Kaydedilmemiş değişiklikler var', 'Çıkarsanız girdiğiniz bilgiler kaybolur.', 'Çık', true).then(ok => {
      if (!ok) return;
      setLeaving(true);
      afterDialog(() => nav.dispatch(data.action));
    });
  });
}

export const costStyles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
});
const styles = StyleSheet.create({
  cur: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, width: 76, height: 46, borderRadius: 12, borderWidth: 1 },
  strip: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.three, paddingVertical: 12 },
});
