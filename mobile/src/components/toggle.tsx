import { Switch, View } from 'react-native';

import { T } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';

/** Açıklamalı aç / kapa satırı */
export function Toggle({ label, sub, value, onChange, disabled, testID }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; testID: string }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: disabled ? 0.5 : 1 }}>
      <View style={{ flex: 1 }}>
        <T style={{ fontWeight: '600' }}>{label}</T>
        {sub ? <T variant="small">{sub}</T> : null}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: c.primary }} testID={testID} />
    </View>
  );
}
