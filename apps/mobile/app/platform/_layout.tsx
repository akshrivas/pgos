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
      <Stack.Screen name="mess" options={{ title: '' }} />
      <Stack.Screen name="mess-day" options={{ title: t('mess.daySheet') }} />
      <Stack.Screen name="mess-members" options={{ title: t('mess.membersTitle') }} />
      <Stack.Screen name="mess-member-new" options={{ title: t('mess.addMember') }} />
      <Stack.Screen name="mess-member" options={{ title: '' }} />
      <Stack.Screen name="mess-pay" options={{ title: t('mess.collect') }} />
      <Stack.Screen name="mess-dues" options={{ title: t('mess.duesTitle') }} />
      <Stack.Screen name="mess-plans" options={{ title: t('mess.plansTitle') }} />
    </Stack>
  );
}
