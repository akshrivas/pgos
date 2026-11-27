import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text } from 'react-native';
import type { Property } from '../lib/types';
import { useUi } from '../state/ui';

/** FR-8.5: one property or All. */
export function PropertySwitcher({ properties, selectedId, allowAll }: { properties: Property[]; selectedId: string | null; allowAll: boolean }) {
  const { t } = useTranslation();
  const setPropertyId = useUi((s) => s.setPropertyId);
  if (properties.length <= 1) return null;
  const options = [...(allowAll ? [{ id: null as string | null, name: t('common.all') }] : []), ...properties.map((p) => ({ id: p.id as string | null, name: p.name }))];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-3 -mx-4 px-4">
      {options.map((o) => {
        const selected = o.id === selectedId;
        return (
          <Pressable
            key={o.id ?? 'all'}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => setPropertyId(o.id)}
            className={`mr-2 min-h-11 justify-center rounded-full border px-4 ${selected ? 'border-brand bg-brand' : 'border-surface-line bg-surface'}`}
          >
            <Text className={selected ? 'font-semibold text-white' : 'text-ink'}>{o.name}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
