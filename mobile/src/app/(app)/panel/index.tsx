import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandMark } from '@/components/brand-mark';
import { Icon } from '@/components/icon';
import { BellButton } from '@/components/notification-inbox';
import { QuickNew } from '@/components/quick-new';
import { RemindersCard } from '@/components/reminders';
import { Empty, T } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth, useModuleOff, useProfile, useOrderAccess } from '@/core/auth';
import { useIsManager, useLinks } from '@/core/network';
import { useUnreadCount } from '@/core/notifications-inbox';
import { useApi } from '@/core/query';
import { pendingCount, type IncomingList } from '@/core/einvoice';
import { visibleGroups, type Tone } from '@/core/home-tiles';
import { homeRates } from '@/core/rates';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/core/i18n';
import { localeOf } from '@/core/i18n-core';

export default function Home() {
  const t = useT();
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  // Kısıtlı profil (usta): yalnız izinli kutucuklar; hatırlatıcılar gösterilmez
  const { restricted } = useOrderAccess();
  const qc = useQueryClient();
  // Merkez Bankası döviz satış kuru (alınamazsa firmanın kayıtlı kuru)
  const tcmb = useApi<{ usd: number; eur: number }>('/api/tcmb-rates', undefined, { staleTime: 30 * 60 * 1000, retry: false });
  const saved = useApi<{ usdToTry?: number; eurToTry?: number }>(tcmb.isError ? '/api/company' : null);
  const rateText = homeRates(tcmb.data ?? null, tcmb.isError ? saved.data ?? null : null);
  const moduleOff = useModuleOff();
  const profile = useProfile();
  // Gelen e-faturalar Alışlar ekranında; kaydedilmemiş sayısı Alışlar kutucuğunda (n11faturam'a gitmez)
  const incoming = useApi<IncomingList>(restricted ? null : '/api/einvoice/incoming', { status: 'NEW' }, { retry: false });
  const manager = useIsManager();
  const groups = visibleGroups({
    owner: manager,
    pages: user?.type === 'staff' ? user.allowedPages ?? [] : [],
    restricted,
    materialSupplier: profile.calculator,
    noCosting: !profile.recipe && !profile.calculator,
    moduleOff,
  });
  const tones: Record<Tone, { fg: string; bg: string }> = {
    primary: { fg: c.primary, bg: c.primarySoft },
    success: { fg: c.success, bg: c.successSoft },
    warning: { fg: c.warning, bg: c.warningSoft },
    neutral: { fg: c.textSecondary, bg: c.border },
  };
  // Onay bekleyen firma ağı istekleri: Ayarlar → Firma ağı'nda; sayısı dişlide (yalnız onaylayabilecek kullanıcıya)
  const links = useLinks(null, manager);
  const unread = useUnreadCount();
  const networkPending = links.data?.asSeller.filter(l => l.status === 'PENDING').length ?? 0;
  const badges = { incoming: incoming.data?.configured ? pendingCount(incoming.data) : 0 };

  return (
    <SafeAreaView edges={['left', 'right']} style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: Spacing.six }}
        refreshControl={<RefreshControl refreshing={tcmb.isRefetching} onRefresh={() => { void qc.invalidateQueries({ queryKey: ['/api/reminders'] }); void tcmb.refetch(); void unread.refetch(); void incoming.refetch(); if (manager) void links.refetch(); }} />}
      >
        {/* Bordo karşılama bandı: durum çubuğunun arkasına kadar uzanır */}
        <View style={[styles.hero, { backgroundColor: c.strong, paddingTop: insets.top + Spacing.three }]}>
          <View style={styles.head}>
            <BrandMark size={38} inverse />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T color={c.strongText} numberOfLines={1} style={styles.brand} testID="home-brand">SOLE COST</T>
              <T variant="small" color={c.strongMuted} numberOfLines={1} testID="home-user">{user?.name ? t('Merhaba, {name}', { name: user.name }) : t('Hoş geldiniz')}</T>
            </View>
            <BellButton href="/bildirimler" unread={unread.data ?? 0} color={c.strongText}
              background="rgba(255,255,255,0.14)" border="rgba(255,255,255,0.22)" />
            <Pressable onPress={() => router.push('/ayarlar')} hitSlop={10} accessibilityRole="button" testID="home-settings"
              accessibilityLabel={networkPending ? t('Ayarlar, {n} bağlantı isteği bekliyor', { n: networkPending }) : t('Ayarlar')}
              style={[styles.round, { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.22)' }]}>
              <Icon name="settings" size={20} color={c.strongText} />
              {networkPending ? (
                <View style={[styles.gearBadge, { backgroundColor: c.danger }]} testID="home-settings-badge">
                  <T color="#fff" style={{ fontSize: 11, fontWeight: '700' }}>{networkPending}</T>
                </View>
              ) : null}
            </Pressable>
          </View>
          <View style={styles.subline}>
            <T variant="small" color={c.strongMuted}>{new Date().toLocaleDateString(localeOf(t.lang), { weekday: 'long', day: 'numeric', month: 'long' })}</T>
            {rateText ? <T variant="small" color={c.strongMuted} testID="home-rates">{t.lang === 'en' ? rateText.replace('(kayıtlı)', '(saved)') : rateText}</T> : null}
          </View>
        </View>

        <View style={styles.page}>
        <QuickNew />
        {/* Ör. yalnız "Muhasebeci dosyası" izni olan kullanıcı */}
        {groups.length === 0 ? <Empty message={t('Telefonda size açık bir ekran yok. SoleCost’u bilgisayarınızın tarayıcısından açın.')} /> : null}
        {groups.map(g => (
          <View key={g.title} style={{ gap: 10 }}>
            {groups.length > 1 ? <View accessible accessibilityRole="header"><T variant="label" style={styles.groupTitle}>{t(g.title)}</T></View> : null}
            <View style={styles.grid}>
              {g.tiles.map(tile => {
                const tone = tones[tile.tone];
                return (
                  <Pressable
                    key={tile.label}
                    onPress={() => router.push(tile.href)}
                    accessibilityRole="button"
                    accessibilityLabel={tile.badge && badges[tile.badge] ? t('{x}, {n} kaydedilmemiş gelen fatura', { x: t(tile.label), n: badges[tile.badge] }) : t(tile.label)}
                    testID={tile.testID}
                    style={({ pressed }) => [styles.tile, { backgroundColor: c.card, borderColor: c.border, shadowColor: c.shadow }, pressed && { opacity: 0.7, transform: [{ scale: 0.97 }] }]}
                  >
                    <View style={[styles.tileIcon, { backgroundColor: tone.bg }]}>
                      <Icon name={tile.icon} size={26} color={tone.fg} />
                    </View>
                    {tile.badge && badges[tile.badge] ? (
                      <View style={[styles.badge, { backgroundColor: c.danger }]} testID={`${tile.testID}-badge`}>
                        <T color="#fff" style={{ fontSize: 12, fontWeight: '700' }}>{badges[tile.badge]}</T>
                      </View>
                    ) : null}
                    <T style={styles.tileLabel} numberOfLines={2}>{t(tile.label)}</T>
                  </Pressable>
                );
              })}
              {/* Eksik satırda kutucuklar genişlemesin: boş yerler doldurulur */}
              {Array.from({ length: (3 - (g.tiles.length % 3)) % 3 }, (_, i) => <View key={`bos-${i}`} style={styles.filler} />)}
            </View>
          </View>
        ))}

        {/* Ödeme hatırlatıcıları (eksi stok uyarısı Panel'den kaldırıldı; Stok ekranında süzülebilir) */}
        {!restricted ? <RemindersCard /> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  hero: {
    paddingHorizontal: Spacing.three, paddingBottom: Spacing.five, gap: Spacing.two,
    borderBottomLeftRadius: 28, borderBottomRightRadius: 28,
  },
  page: { padding: Spacing.three, gap: Spacing.four, width: '100%', maxWidth: 720, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  brand: { fontSize: 26, fontWeight: '800', letterSpacing: 2 },
  subline: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  groupTitle: { fontSize: 15, fontWeight: '700', paddingHorizontal: 4 },
  gearBadge: { position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: {
    // 3 sütun: (100% - 2 boşluk) / 3
    flexBasis: '30%', flexGrow: 1, maxWidth: '32%', aspectRatio: 1,
    borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 8,
    shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 2,
  },
  filler: { flexBasis: '30%', flexGrow: 1, maxWidth: '32%' },
  tileIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  badge: { position: 'absolute', top: 10, right: 10, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
});
