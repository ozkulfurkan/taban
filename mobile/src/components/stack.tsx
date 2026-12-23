import { Stack } from 'expo-router';
import type { ReactNode } from 'react';
import { useScheme, useTheme } from '@/hooks/use-theme';

// Uygulama içi gezinme: tek native yığın (alt sekme yok; ana sayfa menüsünden açılır)
export function TabStack({ children }: { children?: ReactNode }) {
  const c = useTheme();
  const scheme = useScheme();
  return (
    <Stack
      screenOptions={{
        // Kompakt başlık: büyük başlık + arama çubuğu iOS'ta listenin üstünde yüksek boşluk bırakıyordu
        headerLargeTitle: false,
        // iOS'ta durum çubuğunun rengini etkin ekran belirler (kökteki StatusBar tek başına yetmez)
        statusBarStyle: scheme === 'dark' ? 'light' : 'dark',
        // Ekran kendi başlığını verene kadar rota adı ("cariler/[kind]/[id]/index") görünmesin
        title: '',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: c.background },
        headerTintColor: c.primary,
        headerTitleStyle: { color: c.text },
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: c.background },
      }}
    >
      {children}
    </Stack>
  );
}
