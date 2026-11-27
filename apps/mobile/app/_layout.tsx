import '../global.css';
import '../src/i18n';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queryClient, queryPersister } from '../src/lib/query';
import { useAuth } from '../src/state/auth';
import { Loading } from '../src/ui';

export default function RootLayout() {
  const status = useAuth((s) => s.status);
  const boot = useAuth((s) => s.boot);

  useEffect(() => {
    void boot();
  }, [boot]);

  return (
    <SafeAreaProvider>
      <PersistQueryClientProvider client={queryClient} persistOptions={{ persister: queryPersister, maxAge: 7 * 24 * 60 * 60 * 1000 }}>
        <StatusBar style="dark" />
        {status === 'booting' ? (
          <View className="flex-1 justify-center bg-surface-subtle">
            <Loading />
          </View>
        ) : (
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Protected guard={status === 'signedIn'}>
              <Stack.Screen name="(app)" />
            </Stack.Protected>
            <Stack.Protected guard={status === 'onboarding'}>
              <Stack.Screen name="onboarding/index" />
            </Stack.Protected>
            <Stack.Protected guard={status === 'signedOut'}>
              <Stack.Screen name="(auth)" />
            </Stack.Protected>
          </Stack>
        )}
      </PersistQueryClientProvider>
    </SafeAreaProvider>
  );
}
