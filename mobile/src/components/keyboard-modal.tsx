import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { KeyboardAvoidingView, KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { KeyboardOffset } from './ui';

/**
 * Alttan açılan pencere: klavye açılınca pencere klavye kadar yukarı kalkar, sığmazsa küçülür ve içi kaydırılır.
 * İçindeki giriş alanları (tutar, not, miktar) hiçbir telefonda klavyenin arkasında kalmaz.
 * placement="top": ekranın üstünden açılır (alttaki sekme çubuğunun arkasında kalmaması için).
 */
export function KeyboardSheet({ visible = true, onClose, children, testID, style, placement = 'bottom' }: {
  visible?: boolean; onClose: () => void; children: ReactNode; testID?: string; style?: StyleProp<ViewStyle>;
  placement?: 'bottom' | 'top';
}) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const top = placement === 'top';
  // Karartma pencerenin hemen üstüne kadar iner: arada boşluk kalırsa alttaki ekran (düğmeler) karartılmadan görünür.
  // Pencere ekranı doldursa bile en üstte durum çubuğu kadar karartma kalır.
  const backdrop = (
    <Pressable style={[styles.backdrop, top ? null : { minHeight: insets.top + Spacing.two }]} onPress={onClose}
      accessibilityLabel="Kapat" testID="sheet-backdrop" />
  );
  return (
    <Modal visible={visible} transparent animationType={top ? 'fade' : 'slide'} onRequestClose={onClose}
      statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {top ? null : backdrop}
        <View
          style={[
            styles.sheet,
            { backgroundColor: c.card },
            top
              ? { borderTopLeftRadius: 0, borderTopRightRadius: 0, borderBottomLeftRadius: Radius.lg, borderBottomRightRadius: Radius.lg, paddingTop: insets.top + Spacing.three }
              : { paddingBottom: insets.bottom + Spacing.three },
            style,
          ]}
          testID={testID}
        >
          {top ? null : <View style={[styles.grabber, { backgroundColor: c.border }]} />}
          {children}
        </View>
        {top ? backdrop : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Pencere içinde kaydırma: odaklanan alan klavyenin üstüne kaydırılır */
export function KeyboardScroll({ children, style, contentContainerStyle, testID }: {
  children: ReactNode; style?: StyleProp<ViewStyle>; contentContainerStyle?: StyleProp<ViewStyle>; testID?: string;
}) {
  return (
    <KeyboardAwareScrollView
      bottomOffset={KeyboardOffset}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      style={[{ flexShrink: 1 }, style]}
      contentContainerStyle={contentContainerStyle}
      testID={testID}
    >
      {children}
    </KeyboardAwareScrollView>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, minHeight: 0, backgroundColor: 'rgba(0,0,0,0.35)' },
  // flexShrink: klavye açıkken ekrana sığmayan pencere küçülür, içi kaydırılır
  sheet: {
    flexShrink: 1, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, padding: Spacing.three, gap: Spacing.three,
    width: '100%', maxWidth: 640, alignSelf: 'center',
  },
  grabber: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: Spacing.one },
});
