import { formatINR, type BedOccupancy } from '@pgos/shared';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import { Pencil } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import type { GridRoom } from '../lib/types';
import { useIsOwner } from '../state/auth';
import { Card, colors, Num, Pill, T, tap, type PillTone } from '../ui';

const TONE: Record<BedOccupancy, PillTone> = { OCCUPIED: 'occupied', VACANT: 'vacant', NOTICE: 'notice', BLOCKED: 'blocked' };
const DOT: Record<BedOccupancy, string> = {
  OCCUPIED: colors.occupied.DEFAULT,
  VACANT: colors.line.strong,
  NOTICE: colors.notice.DEFAULT,
  BLOCKED: colors.blocked.DEFAULT,
};
const BG: Record<BedOccupancy, string> = {
  OCCUPIED: colors.occupied.bg,
  VACANT: colors.surface.DEFAULT,
  NOTICE: colors.notice.bg,
  BLOCKED: colors.blocked.bg,
};

/** FR-2.5: compact bed chips with a status dot and a text label (colour is never the only signal). */
/** Tap an occupied bed for the tenant profile, a vacant one to check someone in. */
export function RoomCard({ room, propertyId }: { room: GridRoom; propertyId?: string }) {
  const { t } = useTranslation();
  const isOwner = useIsOwner();
  const filled = room.beds.filter((b) => b.occupancy === 'OCCUPIED' || b.occupancy === 'NOTICE').length;
  const rent = room.billingMode === 'ROOM' ? room.roomRentPaise : room.beds[0]?.bedRentPaise;
  const full = filled === room.beds.length;
  return (
    <Card className="mb-3">
      <View className="mb-3 flex-row items-center justify-between">
        <View className="flex-row items-center">
          <Num className="text-xl">{room.number}</Num>
          {isOwner && propertyId ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('setup.editRoom', { number: room.number })}
              onPress={() => {
                tap();
                router.push({ pathname: '/room/[id]', params: { id: room.id, propertyId } });
              }}
              hitSlop={8}
              className="ml-2 h-8 w-8 items-center justify-center rounded-full bg-surface-sunken"
            >
              <Pencil size={14} color={colors.ink.soft} />
            </Pressable>
          ) : null}
          {room.floorLabel ? (
            <View className="ml-2">
              <Pill caps={false} label={t('rooms.floorN', { floor: room.floorLabel })} />
            </View>
          ) : null}
        </View>
        <View className="items-end">
          {rent != null ? (
            <Num w="semibold" className="text-[15px]">
              {formatINR(rent)}
              <T className="text-xs text-ink-muted">{room.billingMode === 'BED' ? t('rooms.perBed') : ''}</T>
            </Num>
          ) : null}
          <T className={`text-xs ${full ? 'text-occupied' : 'text-ink-muted'}`}>{t('rooms.bedsSummary', { occupied: filled, total: room.beds.length })}</T>
        </View>
      </View>
      <View className="flex-row flex-wrap gap-2">
        {room.beds.map((bed) => (
          <Pressable
            key={bed.id}
            accessibilityRole="button"
            disabled={bed.occupancy === 'BLOCKED' || (room.billingMode === 'ROOM' && !bed.stay && room.beds.some((b) => b.stay))}
            onPress={() => {
              tap();
              if (bed.stay) router.push({ pathname: '/tenant/[id]', params: { id: bed.stay.tenantId } });
              else router.push({ pathname: '/check-in', params: { roomId: room.id, bedId: room.billingMode === 'ROOM' ? '' : bed.id, propertyId: propertyId ?? '' } });
            }}
            accessibilityLabel={`${room.number}-${bed.label} ${t(`bed.${bed.occupancy}`)}${bed.stay ? ` ${bed.stay.tenantName}` : ''}`}
            style={{ backgroundColor: BG[bed.occupancy], borderColor: bed.occupancy === 'VACANT' ? colors.line.DEFAULT : 'transparent' }}
            className="min-w-[30%] flex-1 rounded-xl border px-3 py-2.5 active:opacity-70"
          >
            <View className="flex-row items-center justify-between">
              <T w="bold" className="text-[15px]">
                {bed.label}
              </T>
              <View className="h-2 w-2 rounded-full" style={{ backgroundColor: DOT[bed.occupancy] }} />
            </View>
            {bed.stay ? (
              <T w="medium" numberOfLines={1} className="mt-1 text-xs text-ink-soft">
                {bed.stay.tenantName}
              </T>
            ) : (
              <View className="mt-1">
                <T w="medium" className="text-xs" style={{ color: colors[TONE[bed.occupancy]].DEFAULT }}>
                  {t(`bed.${bed.occupancy}`)}
                </T>
              </View>
            )}
          </Pressable>
        ))}
      </View>
    </Card>
  );
}
