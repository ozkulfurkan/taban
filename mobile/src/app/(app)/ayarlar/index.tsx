import { Stack } from 'expo-router';
import { SettingsBody } from '@/components/settings';
import { useT } from '@/core/i18n';

export default function Ayarlar() {
  const t = useT();
  return (
    <>
      <Stack.Screen options={{ title: t('Ayarlar') }} />
      <SettingsBody />
    </>
  );
}
