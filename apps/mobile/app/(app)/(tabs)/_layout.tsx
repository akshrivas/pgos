import { Tabs } from 'expo-router';
import { TabBar } from '../../../src/features/TabBar';

/** FSD §7: five tabs, Today opens by default, Collect rent in the middle of the bar. */
export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: '#F5F6F8' } }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="rooms" />
      <Tabs.Screen name="tenants" />
      <Tabs.Screen name="money" />
      <Tabs.Screen name="more" />
    </Tabs>
  );
}
