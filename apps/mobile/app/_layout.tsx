import '../global.css';
import '../src/i18n';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, useFonts } from '@expo-google-fonts/inter';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { queryClient, queryPersister } from '../src/lib/query';
import { useAuth } from '../src/state/auth';
import { Brand } from '../src/features/Brand';

export default function RootLayout() {
  const status = useAuth((s) => s.status);
  const isPlatformAdmin = useAuth((s) => s.isPlatformAdmin);
  const boot = useAuth((s) => s.boot);
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });

  useEffect(() => {
    void boot();
  }, [boot]);

  const ready = status !== 'booting' && (fontsLoaded || !!fontError);

  return (
    <SafeAreaProvider>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister: queryPersister, maxAge: 7 * 24 * 60 * 60 * 1000 }}
        // Show the saved cache at once (FSD §9: Today from cache), then refresh it from the server.
        onSuccess={() => void queryClient.invalidateQueries()}
      >
        <StatusBar style="dark" />
        {!ready ? (
          <View className="flex-1 items-center justify-center bg-canvas">
            <Brand size={64} />
          </View>
        ) : (
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F5F6F8' } }}>
            <Stack.Protected guard={status === 'signedIn'}>
              <Stack.Screen name="(app)" />
            </Stack.Protected>
            <Stack.Protected guard={status === 'partner' || status === 'admin' || (status === 'signedIn' && isPlatformAdmin)}>
              <Stack.Screen name="platform" />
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
