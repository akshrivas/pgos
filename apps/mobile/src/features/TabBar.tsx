import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { router } from 'expo-router';
import { BedDouble, House, IndianRupee, LayoutGrid, Users, Wallet, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, T, tap } from '../ui';

const ICONS: Record<string, { icon: LucideIcon; key: string }> = {
  index: { icon: House, key: 'today' },
  rooms: { icon: BedDouble, key: 'rooms' },
  tenants: { icon: Users, key: 'tenants' },
  money: { icon: Wallet, key: 'money' },
  more: { icon: LayoutGrid, key: 'more' },
};

/**
 * FSD §7: five tabs with Collect rent one tap away. The Collect button sits
 * raised in the middle of the bar so it never covers screen content.
 */
export function TabBar({ state, navigation }: BottomTabBarProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const tabs = state.routes.map((route, index) => ({ route, index, meta: ICONS[route.name] })).filter((x) => x.meta);

  const renderTab = ({ route, index, meta }: (typeof tabs)[number]) => {
    const focused = state.index === index;
    const Icon = meta!.icon;
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={t(`tabs.${meta!.key}`)}
        onPress={() => {
          tap();
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
        }}
        className="flex-1 items-center justify-center pt-2"
      >
        <Icon size={22} color={focused ? colors.ink.DEFAULT : colors.ink.faint} strokeWidth={focused ? 2.4 : 2} />
        <T w={focused ? 'semibold' : 'medium'} className={`mt-1 text-[11px] ${focused ? 'text-ink' : 'text-ink-faint'}`}>
          {t(`tabs.${meta!.key}`)}
        </T>
      </Pressable>
    );
  };

  return (
    <View
      className="flex-row border-t border-line bg-surface"
      style={{ paddingBottom: Math.max(insets.bottom, 8), shadowColor: '#0B1220', shadowOpacity: 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: -4 }, elevation: 8 }}
    >
      {tabs.slice(0, 2).map(renderTab)}
      <View className="flex-1 items-center">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('collect.button')}
          onPress={() => {
            tap();
            router.push('/collect');
          }}
          className="-mt-5 h-[60px] w-[60px] items-center justify-center rounded-full bg-brand active:bg-brand-dark"
          style={{ borderWidth: 4, borderColor: colors.canvas, shadowColor: colors.brand.DEFAULT, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}
        >
          <IndianRupee size={26} color="#fff" strokeWidth={2.4} />
        </Pressable>
        <T w="semibold" className="mt-0.5 text-[11px] text-brand">
          {t('collect.button')}
        </T>
      </View>
      {tabs.slice(2).map(renderTab)}
    </View>
  );
}
