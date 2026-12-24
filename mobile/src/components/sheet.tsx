import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Icon, type IconName } from './icon';
import { KeyboardScroll, KeyboardSheet } from './keyboard-modal';
import { T } from './ui';
import { useT } from '@/core/i18n';

export type SheetAction = { label: string; icon?: IconName; destructive?: boolean; onPress: () => void; testID?: string };

/**
 * Seçenek listesi (Android'deki 3 düğme sınırı olmadan). Varsayılan alttan açılır;
 * "top" ekranın üstünden açılır (alttaki sekme çubuğunun arkasında kalmaması için).
 */
export function Sheet({ visible, onClose, title, description, actions = [], groups, children, placement = 'bottom' }: {
  visible: boolean; onClose: () => void; title: string; description?: string; actions?: SheetAction[]; children?: ReactNode;
  /** Başlıklı gruplar (☰ menüsü) */
  groups?: { title: string; actions: SheetAction[] }[];
  placement?: 'bottom' | 'top';
}) {
  const t = useT();
  const c = useTheme();
  // Gruplu menüde satırlar kutu içindedir; ilk satırın üst çizgisi olmaz
  const row = (a: SheetAction, i: number) => (
    <Pressable
      key={a.label}
      testID={a.testID}
      accessibilityRole="button"
      onPress={() => { onClose(); a.onPress(); }}
      style={({ pressed }) => [styles.action, { borderTopColor: c.border }, groups ? styles.grouped : null, groups && i === 0 ? { borderTopWidth: 0 } : null, pressed && { opacity: 0.6 }]}
    >
      {a.icon ? <Icon name={a.icon} color={a.destructive ? c.danger : c.primary} /> : null}
      <T color={a.destructive ? c.danger : c.text} style={{ fontWeight: '500' }}>{a.label}</T>
    </Pressable>
  );
  return (
    <KeyboardSheet visible={visible} onClose={onClose} placement={placement} testID="sheet" style={{ gap: Spacing.two }}>
      <KeyboardScroll contentContainerStyle={{ gap: Spacing.two }}>
        <T variant="heading">{title}</T>
        {description ? <T variant="small">{description}</T> : null}
        {children}
        <View style={{ marginTop: Spacing.two }}>
          {actions.map(row)}
          {groups?.map(g => (
            <View key={g.title} style={styles.group}>
              <View accessible accessibilityRole="header"><T variant="label">{g.title}</T></View>
              <View style={[styles.groupBox, { backgroundColor: c.background }]}>
                {g.actions.map((a, i) => row(a, i))}
              </View>
            </View>
          ))}
          <Pressable onPress={onClose} accessibilityRole="button" style={[styles.action, { borderTopColor: c.border, justifyContent: 'center' }]}>
            <T color={c.textSecondary}>{t('Vazgeç')}</T>
          </Pressable>
        </View>
      </KeyboardScroll>
    </KeyboardSheet>
  );
}

const styles = StyleSheet.create({
  group: { gap: 6, marginBottom: Spacing.three },
  groupBox: { borderRadius: Radius.md, overflow: 'hidden' },
  grouped: { paddingHorizontal: 14, paddingVertical: 13 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth },
});
