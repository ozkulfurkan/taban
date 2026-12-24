import { useRef, useState, type ComponentRef } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View, type TextInput } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandMark } from '@/components/brand-mark';
import { Button, Card, Field, KeyboardOffset, ListRow, Segmented, T } from '@/components/ui';
import { useAuth } from '@/core/auth';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { setDeviceLang, useT } from '@/core/i18n';

type AccountChoice = { id: string; companyName: string; portalType: string };

export default function Login() {
  const t = useT();
  const c = useTheme();
  const { signIn } = useAuth();
  const [kind, setKind] = useState<'staff' | 'portal'>('staff');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Aynı e-posta birden fazla firmanın portalında kayıtlıysa önce firma seçilir
  const [accounts, setAccounts] = useState<AccountChoice[] | null>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const submit = async (accountId?: string) => {
    if (!email.trim() || !password) { setError(t('E-posta ve şifrenizi girin.')); return; }
    setBusy(true); setError('');
    try {
      await signIn(email, password, kind, accountId);
    } catch (e: any) {
      if (e?.code === 'CHOOSE_ACCOUNT' && Array.isArray(e?.data?.accounts) && e.data.accounts.length) setAccounts(e.data.accounts);
      else setError(e?.message ? t(e.message) : t('Giriş yapılamadı'));
    } finally {
      setBusy(false);
    }
  };

  if (accounts) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
        <View style={styles.wrap} testID="account-chooser">
          <View style={styles.brand}>
            <BrandMark size={56} />
            <T variant="title">{t('Firma seçin')}</T>
            <T variant="small" style={{ textAlign: 'center' }}>{t('Bu e-posta birden fazla firmanın portalında kayıtlı. Giriş yapmak istediğiniz firmayı seçin.')}</T>
          </View>
          <Card style={{ padding: 0, gap: 0 }}>
            {accounts.map(a => (
              <ListRow key={a.id} title={a.companyName} subtitle={a.portalType === 'SUBCONTRACTOR' ? t('Fasoncu portalı') : t('Müşteri portalı')}
                onPress={busy ? undefined : () => { void submit(a.id); }} testID={`choose-${a.id}`} />
            ))}
          </Card>
          {error ? <T color={c.danger} testID="login-error">{error}</T> : null}
          <Button title={t('Geri')} variant="ghost" onPress={() => { setAccounts(null); setError(''); }} loading={busy} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      {/* Klavye açılınca şifre alanı ve "Giriş yap" klavyenin üstüne kaydırılır; küçük ekranda içerik kaydırılabilir */}
      <KeyboardAwareScrollView bottomOffset={KeyboardOffset} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.wrap}>
        <View style={styles.brand}>
          <BrandMark size={64} />
          <T variant="title">SoleCost</T>
          <T variant="small">{t('Cari, stok, sipariş ve maliyet tek yerde')}</T>
        </View>

        <Segmented
          value={kind}
          onChange={v => { setKind(v); setError(''); }}
          options={[{ value: 'staff', label: t('Firma girişi') }, { value: 'portal', label: t('Müşteri portalı') }]}
        />

        <View style={{ gap: Spacing.three }}>
          <Field label={t('E-posta')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email"
            keyboardType="email-address" textContentType="username" returnKeyType="next"
            submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()} testID="login-email" />
          <Field ref={passwordRef} label={t('Şifre')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password"
            textContentType="password" returnKeyType="go" onSubmitEditing={() => { void submit(); }} testID="login-password" />
          {error ? <T color={c.danger} testID="login-error">{error}</T> : null}
          <Button title={t('Giriş yap')} onPress={() => { void submit(); }} loading={busy} testID="login-submit" />
        </View>

        <View style={styles.links}>
          {kind === 'staff' ? (
            <>
              <Pressable onPress={() => router.push({ pathname: '/sifremi-unuttum', params: email.trim() ? { email: email.trim() } : {} })}
                accessibilityRole="link" testID="login-forgot">
                <T color={c.primary}>{t('Şifremi unuttum')}</T>
              </Pressable>
              {/* App Store 3.1.1: uygulamada hesap kaydı ve kayıt/ücret sayfasına bağlantı yoktur; hesabı firma açar */}
              <T variant="small" style={{ textAlign: 'center' }} testID="login-account-info">
                {t('Hesabınız firmanız tarafından açılır. Giriş bilgileriniz için firma yöneticinize başvurun.')}
              </T>
            </>
          ) : (
            // Portal hesabını ve şifresini satıcı firma yönetir
            <T variant="small" style={{ textAlign: 'center' }}>
              {t('Portal hesabınızı çalıştığınız firma açar. Şifrenizi unuttuysanız firmadan yenilemesini isteyin.')}
            </T>
          )}
          <Pressable onPress={() => setDeviceLang(t.lang === 'tr' ? 'en' : 'tr')} hitSlop={10} accessibilityRole="button" testID="login-lang">
            <T variant="small" color={c.primary}>{t.lang === 'tr' ? 'English' : 'Türkçe'}</T>
          </Pressable>
        </View>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: Spacing.four, gap: Spacing.four, width: '100%', maxWidth: 440, alignSelf: 'center' },
  brand: { alignItems: 'center', gap: Spacing.one },
  logo: { width: 64, height: 64, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.two },
  links: { alignItems: 'center', gap: Spacing.three },
});
