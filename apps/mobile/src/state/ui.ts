import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { kv } from '../lib/storage';

interface UiState {
  /** FR-8.5 property switcher: a property id, or null for All. */
  propertyId: string | null;
  setPropertyId: (id: string | null) => void;
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      propertyId: null,
      setPropertyId: (propertyId) => set({ propertyId }),
    }),
    { name: 'pgos.ui', storage: createJSONStorage(() => kv) },
  ),
);
