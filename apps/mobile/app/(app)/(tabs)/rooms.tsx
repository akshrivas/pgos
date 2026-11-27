import { router } from 'expo-router';
import { BedDouble, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { PropertySwitcher } from '../../../src/features/PropertySwitcher';
import { useRoomGrid, useSelectedProperty } from '../../../src/features/queries';
import { RoomCard } from '../../../src/features/RoomCard';
import { errorMessage } from '../../../src/lib/errors';
import { useIsOwner } from '../../../src/state/auth';
import { Choice, EmptyState, ErrorBanner, Header, IconButton, Loading, Screen } from '../../../src/ui';

/** FR-2.5: every room with bed chips; filter by status and floor. */
export default function Rooms() {
  const { t } = useTranslation();
  const isOwner = useIsOwner();
  const { property, properties } = useSelectedProperty(false);
  const grid = useRoomGrid(property?.id);
  const [filter, setFilter] = useState<'ALL' | 'VACANT'>('ALL');
  const [floor, setFloor] = useState<string>('ALL');

  const rooms = grid.data?.rooms ?? [];
  const floors = [...new Set(rooms.map((r) => r.floorLabel).filter((f): f is string => !!f))];
  const shown = rooms
    .filter((r) => floor === 'ALL' || r.floorLabel === floor)
    .filter((r) => filter === 'ALL' || r.beds.some((b) => b.occupancy === 'VACANT' || b.occupancy === 'NOTICE'));
  const occ = grid.data?.occupancy;

  return (
    <Screen>
      <Header
        title={t('rooms.title')}
        subtitle={occ ? t('rooms.summary', { rooms: rooms.length, beds: occ.totalBeds }) : property?.name}
        right={isOwner && rooms.length > 0 ? <IconButton icon={Plus} tone="brand" label={t('rooms.addRooms')} onPress={() => router.push('/add-rooms')} /> : undefined}
      />
      <PropertySwitcher properties={properties} selectedId={property?.id ?? null} allowAll={false} />
      {grid.isLoading ? (
        <Loading />
      ) : grid.error ? (
        <ErrorBanner message={errorMessage(t, grid.error)} onRetry={() => grid.refetch()} retryLabel={t('common.retry')} />
      ) : rooms.length === 0 ? (
        <EmptyState
          icon={BedDouble}
          title={t('rooms.empty')}
          hint={t('onboarding.roomsHint')}
          action={isOwner ? t('rooms.emptyAction') : undefined}
          onAction={() => router.push('/add-rooms')}
        />
      ) : (
        <>
          <Choice
            options={[
              { value: 'ALL' as const, label: t('rooms.filterAll') },
              { value: 'VACANT' as const, label: `${t('rooms.filterVacant')} · ${occ ? occ.vacantBeds + occ.noticeBeds : 0}` },
            ]}
            value={filter}
            onChange={setFilter}
          />
          {floors.length > 1 ? (
            <Choice variant="chips" options={[{ value: 'ALL', label: t('common.all') }, ...floors.map((f) => ({ value: f, label: f }))]} value={floor} onChange={setFloor} />
          ) : null}
          <View>
            {shown.map((room) => (
              <RoomCard key={room.id} room={room} propertyId={property?.id} />
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}
