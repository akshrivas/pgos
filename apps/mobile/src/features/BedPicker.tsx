import { formatINR } from '@pgos/shared';
import { Check } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import type { RoomGrid } from '../lib/types';
import { T, tap } from '../ui';

export interface BedChoice {
  roomId: string;
  bedId: string | null;
  label: string;
  rentPaise: number;
}

/** Vacant beds (and empty whole rooms for ROOM billing) grouped by room (FR-3.3: only vacant ones are offered). */
export function vacantChoices(grid: RoomGrid | undefined, exclude?: { roomId: string; bedId: string | null }): { room: string; items: BedChoice[] }[] {
  if (!grid) return [];
  return grid.rooms
    .map((room) => {
      let items: BedChoice[];
      if (room.billingMode === 'ROOM') {
        const empty = room.beds.every((b) => b.occupancy === 'VACANT');
        items = empty && room.roomRentPaise != null ? [{ roomId: room.id, bedId: null, label: room.number, rentPaise: room.roomRentPaise }] : [];
      } else {
        items = room.beds
          .filter((b) => b.occupancy === 'VACANT' && b.status === 'ACTIVE')
          .map((b) => ({ roomId: room.id, bedId: b.id, label: `${room.number}-${b.label}`, rentPaise: b.bedRentPaise }));
      }
      items = items.filter((i) => !(exclude && i.roomId === exclude.roomId && i.bedId === exclude.bedId));
      return { room: room.number, items };
    })
    .filter((g) => g.items.length > 0);
}

export function BedPicker({ groups, value, onChange }: { groups: { room: string; items: BedChoice[] }[]; value: BedChoice | null; onChange: (c: BedChoice) => void }) {
  const { t } = useTranslation();
  return (
    <View className="flex-row flex-wrap gap-2">
      {groups.flatMap((g) =>
        g.items.map((c) => {
          const selected = value?.roomId === c.roomId && value?.bedId === c.bedId;
          return (
            <Pressable
              key={`${c.roomId}-${c.bedId}`}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={c.label}
              onPress={() => {
                tap();
                onChange(c);
              }}
              className={`min-w-[30%] flex-1 rounded-xl border px-3 py-2.5 ${selected ? 'border-ink bg-ink' : 'border-line-strong bg-surface'}`}
            >
              <View className="flex-row items-center justify-between">
                <T w="bold" className={`text-[15px] ${selected ? 'text-white' : 'text-ink'}`}>
                  {c.label}
                </T>
                {selected ? <Check size={16} color="#fff" /> : null}
              </View>
              <T className={`mt-0.5 text-xs ${selected ? 'text-white/70' : 'text-ink-muted'}`}>
                {c.bedId ? formatINR(c.rentPaise) : `${t('checkin.wholeRoom')} · ${formatINR(c.rentPaise)}`}
              </T>
            </Pressable>
          );
        }),
      )}
      {groups.length === 0 ? <T className="text-sm text-ink-muted">{t('checkin.noVacant')}</T> : null}
    </View>
  );
}
