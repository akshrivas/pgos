import { useCallback, useEffect, useState } from 'react';
import { storage } from './storage';

/** Forms keep a draft if the app is closed (FSD §7 screen rules). */
export function useDraft<T>(key: string, initial: T): [T, (next: T | ((prev: T) => T)) => void, () => void] {
  const storageKey = `pgos.draft.${key}`;
  const [value, setValue] = useState<T>(() => {
    const raw = storage.getString(storageKey);
    if (!raw) return initial;
    try {
      return { ...initial, ...(JSON.parse(raw) as T) };
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    storage.set(storageKey, JSON.stringify(value));
  }, [storageKey, value]);

  const clear = useCallback(() => storage.delete(storageKey), [storageKey]);
  return [value, setValue, clear];
}
