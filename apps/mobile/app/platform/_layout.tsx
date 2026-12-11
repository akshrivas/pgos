import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { colors } from '../../src/ui';

/** Platform screens: admin review and the partner's own business. Outside any organisation. */
export default function PlatformLayout() {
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
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="admin" options={{ title: t('admin.title') }} />
      <Stack.Screen name="partner" options={{ headerShown: false }} />
      <Stack.Screen name="partner-edit" options={{ title: t('partner.editTitle') }} />
      <Stack.Screen name="partner-enquiries" options={{ title: t('enquiries.title') }} />
    </Stack>
  );
}
