import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { colors } from '../../src/ui';

export default function AppLayout() {
  const { t } = useTranslation();
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.ink.DEFAULT,
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.canvas },
        headerTitleStyle: { fontFamily: 'Inter_600SemiBold', fontSize: 17 },
        contentStyle: { backgroundColor: colors.canvas },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="collect" options={{ presentation: 'modal', title: t('collect.title') }} />
      <Stack.Screen name="add-rooms" options={{ title: t('rooms.addRoomsTitle') }} />
      <Stack.Screen name="team" options={{ title: t('team.title') }} />
    </Stack>
  );
}
