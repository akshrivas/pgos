import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { registerForPush } from '../../src/features/push';
import { startOutbox } from '../../src/lib/outbox';
import { useTranslation } from 'react-i18next';
import { colors } from '../../src/ui';

export default function AppLayout() {
  const { t } = useTranslation();
  useEffect(() => {
    registerForPush().catch(() => undefined);
    startOutbox();
  }, []);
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
      <Stack.Screen name="room/[id]" options={{ title: t('setup.editTitle') }} />
      <Stack.Screen name="team" options={{ title: t('team.title') }} />
      <Stack.Screen name="tenant-new" options={{ title: t('tenant.add') }} />
      <Stack.Screen name="check-in" options={{ title: t('checkin.title') }} />
      <Stack.Screen name="tenant/[id]" options={{ title: '' }} />
      <Stack.Screen name="tenant-parent" options={{ title: t('tenant.parentTitle') }} />
      <Stack.Screen name="stay/[id]/transfer" options={{ title: t('stay.transferTitle') }} />
      <Stack.Screen name="stay/[id]/rent" options={{ title: t('stay.rentTitle') }} />
      <Stack.Screen name="stay/[id]/notice" options={{ title: t('stay.noticeTitle') }} />
      <Stack.Screen name="remind" options={{ title: t('remind.title') }} />
      <Stack.Screen name="attendance" options={{ title: t('attendance.title') }} />
      <Stack.Screen name="listing" options={{ title: t('listing.title') }} />
      <Stack.Screen name="enquiries" options={{ title: t('enquiries.title') }} />
      <Stack.Screen name="ratings" options={{ title: t('ratings.title') }} />
      <Stack.Screen name="referrals" options={{ title: t('referrals.title') }} />
      <Stack.Screen name="referral-new" options={{ title: t('referrals.pickTitle') }} />
      <Stack.Screen name="add-charge" options={{ title: t('charge.title') }} />
      <Stack.Screen name="payment-reverse" options={{ title: t('reverse.title') }} />
      <Stack.Screen name="add-expense" options={{ title: t('expense.add') }} />
      <Stack.Screen name="checkout" options={{ title: t('checkout.title') }} />
      <Stack.Screen name="reports" options={{ title: t('reports.title') }} />
      <Stack.Screen name="activity" options={{ title: t('activity.title') }} />
      <Stack.Screen name="properties" options={{ title: t('property.title') }} />
      <Stack.Screen name="property-edit" options={{ title: t('property.edit') }} />
      <Stack.Screen name="rent-settings" options={{ title: t('rules.title') }} />
      <Stack.Screen name="templates" options={{ title: t('templates.title') }} />
    </Stack>
  );
}
