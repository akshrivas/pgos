import { Ionicons } from '@expo/vector-icons';
import { router, Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type IconName = ComponentProps<typeof Ionicons>['name'];

const TABS: { name: string; key: string; icon: IconName }[] = [
  { name: 'index', key: 'today', icon: 'today-outline' },
  { name: 'rooms', key: 'rooms', icon: 'bed-outline' },
  { name: 'tenants', key: 'tenants', icon: 'people-outline' },
  { name: 'money', key: 'money', icon: 'wallet-outline' },
  { name: 'more', key: 'more', icon: 'menu-outline' },
];

/** FSD §7: five tabs, Today opens by default, and Collect rent floats on every tab. */
export default function TabsLayout() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1">
      <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: '#0F766E', tabBarLabelStyle: { fontSize: 12 } }}>
        {TABS.map((tab) => (
          <Tabs.Screen
            key={tab.name}
            name={tab.name}
            options={{ title: t(`tabs.${tab.key}`), tabBarIcon: ({ color, size }) => <Ionicons name={tab.icon} color={color} size={size} /> }}
          />
        ))}
      </Tabs>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('collect.button')}
        onPress={() => router.push('/collect')}
        style={{ bottom: insets.bottom + 64 }}
        className="absolute right-4 min-h-14 flex-row items-center rounded-full bg-brand px-5 shadow-lg active:bg-brand-dark"
      >
        <Ionicons name="cash-outline" size={22} color="#fff" />
        <Text className="ml-2 text-base font-semibold text-white">{t('collect.button')}</Text>
      </Pressable>
    </View>
  );
}
