import { Building2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView } from 'react-native';
import type { Property } from '../lib/types';
import { useUi } from '../state/ui';
import { colors, T, tap } from '../ui';

/** FR-8.5: one property or All. Hidden when there is only one property. */
export function PropertySwitcher({ properties, selectedId, allowAll }: { properties: Property[]; selectedId: string | null; allowAll: boolean }) {
  const { t } = useTranslation();
  const setPropertyId = useUi((s) => s.setPropertyId);
  if (properties.length <= 1) return null;
  const options = [...(allowAll ? [{ id: null as string | null, name: t('common.all') }] : []), ...properties.map((p) => ({ id: p.id as string | null, name: p.name }))];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5 mb-5" contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
      {options.map((o) => {
        const selected = o.id === selectedId;
        return (
          <Pressable
            key={o.id ?? 'all'}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => {
              tap();
              setPropertyId(o.id);
            }}
            className={`min-h-10 flex-row items-center rounded-full border px-4 ${selected ? 'border-ink bg-ink' : 'border-line-strong bg-surface'}`}
          >
            {o.id ? <Building2 size={14} color={selected ? '#fff' : colors.ink.muted} style={{ marginRight: 6 }} /> : null}
            <T w="medium" className={`text-sm ${selected ? 'text-white' : 'text-ink-soft'}`}>
              {o.name}
            </T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
