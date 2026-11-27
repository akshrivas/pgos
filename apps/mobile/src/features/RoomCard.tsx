import { formatINR, type BedOccupancy } from '@pgos/shared';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import type { GridRoom } from '../lib/types';

const BOX: Record<BedOccupancy, string> = {
  OCCUPIED: 'border-occupied bg-occupied-bg',
  VACANT: 'border-surface-line bg-vacant-bg',
  NOTICE: 'border-notice bg-notice-bg',
  BLOCKED: 'border-blocked bg-blocked-bg',
};
const TEXT: Record<BedOccupancy, string> = {
  OCCUPIED: 'text-occupied',
  VACANT: 'text-vacant',
  NOTICE: 'text-notice',
  BLOCKED: 'text-blocked',
};

/** FR-2.5: bed boxes coloured by status, always with a text label (colour is never the only signal). */
export function RoomCard({ room }: { room: GridRoom }) {
  const { t } = useTranslation();
  const occupied = room.beds.filter((b) => b.occupancy === 'OCCUPIED' || b.occupancy === 'NOTICE').length;
  const rent = room.billingMode === 'ROOM' ? room.roomRentPaise : room.beds[0]?.bedRentPaise;
  return (
    <View className="mb-3 rounded-2xl border border-surface-line bg-surface p-3">
      <View className="mb-2 flex-row items-center justify-between">
        <Text className="text-lg font-semibold text-ink">{t('rooms.roomN', { number: room.number })}</Text>
        <Text className="text-sm text-ink-muted">
          {room.floorLabel ? `${room.floorLabel} · ` : ''}
          {rent != null ? `${formatINR(rent)}${room.billingMode === 'BED' ? t('rooms.perBed') : ''}` : ''}
        </Text>
      </View>
      <View className="flex-row flex-wrap gap-2">
        {room.beds.map((bed) => (
          <View
            key={bed.id}
            accessible
            accessibilityLabel={`${room.number}-${bed.label} ${t(`bed.${bed.occupancy}`)}${bed.stay ? ` ${bed.stay.tenantName}` : ''}`}
            className={`min-h-16 w-[30%] min-w-20 rounded-xl border p-2 ${BOX[bed.occupancy]}`}
          >
            <Text className="font-bold text-ink">{bed.label}</Text>
            <Text className={`text-xs font-semibold ${TEXT[bed.occupancy]}`}>{t(`bed.${bed.occupancy}`)}</Text>
            {bed.stay ? (
              <Text numberOfLines={1} className="text-xs text-ink-muted">
                {bed.stay.tenantName}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      <Text className="mt-2 text-xs text-ink-muted">{t('rooms.bedsSummary', { occupied, total: room.beds.length })}</Text>
    </View>
  );
}
