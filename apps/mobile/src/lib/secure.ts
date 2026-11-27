import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Refresh token lives in the OS keystore (FSD §9 Security). Web (dev preview only) falls back to localStorage. */
const KEY = 'pgos.refreshToken';

export async function readRefreshToken(): Promise<string | null> {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
  return SecureStore.getItemAsync(KEY);
}

export async function writeRefreshToken(token: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    if (token) globalThis.localStorage?.setItem(KEY, token);
    else globalThis.localStorage?.removeItem(KEY);
    return;
  }
  if (token) await SecureStore.setItemAsync(KEY, token);
  else await SecureStore.deleteItemAsync(KEY);
}
