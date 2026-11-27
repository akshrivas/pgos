import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

export default function AppLayout() {
  const { t } = useTranslation();
  return (
    <Stack screenOptions={{ headerTintColor: '#0F766E' }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="collect" options={{ presentation: 'modal', title: t('collect.title') }} />
      <Stack.Screen name="add-rooms" options={{ title: t('rooms.addRoomsTitle') }} />
      <Stack.Screen name="team" options={{ title: t('team.title') }} />
    </Stack>
  );
}
