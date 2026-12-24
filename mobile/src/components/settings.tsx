import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Share, Switch, View } from 'react-native';

import { Sheet } from '@/components/sheet';
import { api } from '@/core/api';

import { Button, Card, ListRow, Screen, Section, Segmented, T } from '@/components/ui';
import { useAuth } from '@/core/auth';
import { useBiometric } from '@/core/biometric';
import { WEB_URL } from '@/core/config';
import { confirm, notify } from '@/core/dialog';
import { inviteMessage } from '@/core/invite';
import { pickImage, uploadCompanyLogo } from '@/core/product-image';
import { useIsManager, useLinks } from '@/core/network';
import { useThemePreference } from '@/core/theme-pref';
import { useApi } from '@/core/query';
import { useTheme } from '@/hooks/use-theme';
import { setAccountLang, setDeviceLang, useT, type Lang } from '@/core/i18n';

const ROLE: Record<string, string> = { ADMIN: 'Yönetici', COMPANY_OWNER: 'Firma sahibi', EDITOR: 'Düzenleyici', VIEWER: 'Görüntüleyici' };

/** Firma kodu ve bekleyen bağlantı istekleri: Firma Ağı ekranına açılır (yalnızca firma kullanıcısında) */
function NetworkRow() {
  const t = useT();
  const code = useApi<{ code: string }>('/api/network/code');
  const links = useLinks();
  const pending = links.data?.asSeller.filter(l => l.status === 'PENDING').length ?? 0;
  return (
    <Section title={t('Firma ağı')}>
      <Card style={{ padding: 0, gap: 0 }}>
        <ListRow
          title={t('Firma kodu: {code}', { code: code.data?.code ?? '…' })}
          subtitle={pending ? t('{n} bağlantı isteği bekliyor', { n: pending }) : t('Kodu paylaşın, bağlantı isteklerini yönetin')}
          onPress={() => router.push('/baglantilar')}
          testID="settings-network"
        />
      </Card>
    </Section>
  );
}

/** Firma logosu: katalog PDF'i, ekstre ve teklif çıktılarında görünür (yalnızca firma sahibi / yönetici) */
function CompanyLogo() {
  const t = useT();
  const c = useTheme();
  const qc = useQueryClient();
  const company = useApi<{ logoUrl: string | null; name: string }>('/api/company');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const logo = company.data?.logoUrl;

  const save = async (source: 'camera' | 'library' | null) => {
    setBusy(true);
    try {
      if (source) {
        await new Promise(r => setTimeout(r, 400)); // seçenek penceresi kapanmadan iOS seçiciyi açmaz
        const img = await pickImage(source, { maxSide: 512, format: 'png', square: false });
        if (!img) return;
        await uploadCompanyLogo(img);
        notify(t('Logo güncellendi'), t('Katalog ve ekstre çıktılarında kullanılacak.'), 'success');
      } else {
        if (!(await confirm(t('Logo kaldırılsın mı?'), t('Çıktılarda firma adının baş harfi görünür.'), t('Kaldır'), true))) return;
        await uploadCompanyLogo(null);
      }
      await qc.invalidateQueries({ queryKey: ['/api/company'] });
    } catch (e: any) {
      notify(t('Logo kaydedilemedi'), e?.message || t('Tekrar deneyin.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={t('Firma logosu')}>
      <Card onPress={() => setOpen(true)} testID="settings-logo" style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {logo ? <Image source={{ uri: logo }} style={{ width: 64, height: 64 }} contentFit="contain" /> : <T variant="title" color={c.primary}>{(company.data?.name ?? '?').slice(0, 1).toLocaleUpperCase('tr-TR')}</T>}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T style={{ fontWeight: '700' }} color={c.primary}>{busy ? t('Yükleniyor…') : logo ? t('Logoyu değiştir') : t('Logo yükle')}</T>
          <T variant="small">{t('Katalog PDF\'i, ekstre ve tekliflerde görünür. PNG, JPEG ya da WebP.')}</T>
        </View>
      </Card>
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={t('Firma logosu')}
        actions={[
          { label: t('Galeriden seç'), icon: 'image', onPress: () => { void save('library'); }, testID: 'logo-library' },
          { label: t('Fotoğraf çek'), icon: 'camera', onPress: () => { void save('camera'); }, testID: 'logo-camera' },
          ...(logo ? [{ label: t('Logoyu kaldır'), icon: 'trash' as const, destructive: true, onPress: () => { void save(null); } }] : []),
        ]}
      />
    </Section>
  );
}

/** Günlük özet e-postası (her sabah 10:00): firma sahibi / yönetici açıp kapatır */
function DailySummarySwitch() {
  const t = useT();
  const c = useTheme();
  const qc = useQueryClient();
  const company = useApi<{ dailySummaryEmail?: boolean }>('/api/company');
  const [busy, setBusy] = useState(false);
  const on = company.data?.dailySummaryEmail !== false;
  const set = async (v: boolean) => {
    setBusy(true);
    try {
      await api('/api/company', { method: 'PUT', body: { dailySummaryEmail: v } });
      await qc.invalidateQueries({ queryKey: ['/api/company'] });
    } catch (e: any) {
      notify(t('Kaydedilemedi'), e?.message || t('Tekrar deneyin.'), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title={t('E-posta')}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T style={{ fontWeight: '600' }}>{t('Günlük özet e-postası')}</T>
          <T variant="small">{t('Her sabah 10:00\'da bekleyen siparişler ve kasa/banka detayı gönderilir.')}</T>
        </View>
        <Switch value={on} disabled={busy || company.isLoading} onValueChange={v => { void set(v); }} trackColor={{ true: c.primary }} testID="settings-daily-summary" />
      </Card>
    </Section>
  );
}

/** Uygulama dili: firma kullanıcısında hesaba (web ile ortak), portalda cihaza kaydedilir */
function LanguageSection() {
  const { user } = useAuth();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const pick = async (lang: Lang) => {
    if (lang === t.lang || busy) return;
    if (user?.type !== 'staff') return setDeviceLang(lang);
    setBusy(true);
    try {
      await api('/api/settings', { method: 'PUT', body: { language: lang } });
      setDeviceLang(lang); // çıkıştan sonra giriş ekranı da aynı dilde açılsın
      setAccountLang(lang);
    } catch (e: any) {
      notify(t('Dil kaydedilemedi'), e?.message || t('Tekrar deneyin.'), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title={t('Uygulama dili')}>
      <Segmented value={t.lang} onChange={v => { void pick(v); }} options={[{ value: 'tr', label: 'Türkçe' }, { value: 'en', label: 'English' }]} />
      {user?.type === 'staff' && t.lang === 'en' ? <T variant="small">{t('Giriş, ana sayfa, ayarlar ve müşteri portalı İngilizcedir; diğer ekranlar şimdilik Türkçe.')}</T> : null}
    </Section>
  );
}

/** Firma ve portal kullanıcıları için ortak ayarlar içeriği */
export function SettingsBody() {
  const t = useT();
  const c = useTheme();
  const { user, signOut } = useAuth();
  const bio = useBiometric();
  const themePref = useThemePreference();
  const manager = useIsManager();

  const logout = async () => {
    if (await confirm(t('Çıkış yapılsın mı?'), t('Tekrar girişte e-posta ve şifreniz istenir.'), t('Çıkış yap'), true)) await signOut();
  };

  return (
    <Screen>
      <Card>
        <T variant="heading">{user?.name || user?.email}</T>
        <T variant="small">{user?.email}</T>
        {user?.type === 'staff' ? (
          <T variant="small">{user.companyName} · {t(ROLE[user.role] ?? user.role)}</T>
        ) : (
          <T variant="small">{t('Müşteri portalı')}</T>
        )}
      </Card>

      {manager ? <CompanyLogo /> : null}
      {manager ? <DailySummarySwitch /> : null}

      <Section title={t('Hesap')}>
        <Card style={{ padding: 0, gap: 0 }}>
          <ListRow title={t('Şifre değiştir')} subtitle={t('Mevcut şifrenizle yeni şifre belirleyin')} onPress={() => router.push(user?.type === 'portal' ? '/portal-sifre' : '/ayarlar/sifre')} testID="settings-password" />
          {manager ? (
            <ListRow title={t('Kullanıcılar')} subtitle={t('Firma kullanıcısı ekleyin, rol ve izinleri yönetin')} onPress={() => router.push('/ayarlar/kullanicilar')} testID="settings-users" />
          ) : null}
          {user?.type === 'portal' ? (
            <ListRow title={t('Firma değiştir')} subtitle={t('Başka bir firmanın portalına aynı e-postayla girin')}
              onPress={() => { void signOut(); }} testID="settings-switch-company" />
          ) : null}
          {user?.type === 'staff' ? (
            <ListRow title={t('Uygulamayı paylaş')} subtitle={t('Müşterilerinize uygulama ve web bağlantısı gönderin')}
              onPress={() => { void Share.share({ message: inviteMessage(WEB_URL, { companyName: user.companyName }) }); }} testID="settings-share" />
          ) : null}
        </Card>
      </Section>

      {/* G-15: firma kodu ve firma ağı yalnız firma sahibi / yöneticide */}
      {user?.type === 'staff' && manager ? <NetworkRow /> : null}

      <LanguageSection />

      <Section title={t('Görünüm')}>
        <Segmented
          value={themePref.pref}
          onChange={themePref.setPref}
          options={[{ value: 'light', label: t('Açık') }, { value: 'dark', label: t('Koyu') }, { value: 'system', label: t('Sistem') }]}
        />
      </Section>

      {bio.available ? (
        <Section title={t('Güvenlik')}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <T style={{ fontWeight: '600' }}>{t('Face ID / parmak izi kilidi')}</T>
              <T variant="small">{t('Uygulama arka plandan dönünce kimlik doğrulaması ister.')}</T>
            </View>
            <Switch value={bio.enabled} onValueChange={v => { void bio.setEnabled(v); }} trackColor={{ true: c.primary }} />
          </Card>
        </Section>
      ) : null}

      <Section title={t('Yardım')}>
        <Card style={{ padding: 0, gap: 0 }}>
          <ListRow title={t('Destek')} onPress={() => Linking.openURL(`${WEB_URL}/destek`)} />
          <ListRow title={t('Gizlilik Politikası ve KVKK')} onPress={() => Linking.openURL(`${WEB_URL}/gizlilik`)} />
          {user?.type === 'staff' ? (
            <ListRow title={t('Hesabımı sil')} subtitle={t('E-posta koduyla onaylanır, 15 gün sonra silinir')}
              onPress={() => router.push('/ayarlar/hesap-sil')} testID="settings-delete-account" />
          ) : (
            <ListRow title={t('Hesap ve veri silme talebi')} subtitle={t('Portal hesabınızı firmanız yönetir')} onPress={() => Linking.openURL(`${WEB_URL}/destek`)} />
          )}
        </Card>
      </Section>

      <Button title={t('Çıkış yap')} variant="danger" icon="logout" onPress={logout} testID="logout" />
      <T variant="small" style={{ textAlign: 'center' }}>SoleCost {Constants.expoConfig?.version ?? ''}</T>
    </Screen>
  );
}
