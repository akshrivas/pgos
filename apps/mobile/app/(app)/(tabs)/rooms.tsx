import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PropertySwitcher } from '../../../src/features/PropertySwitcher';
import { useRoomGrid, useSelectedProperty } from '../../../src/features/queries';
import { RoomCard } from '../../../src/features/RoomCard';
import { errorMessage } from '../../../src/lib/errors';
import { useIsOwner } from '../../../src/state/auth';
import { Button, Choice, EmptyState, ErrorBanner, Loading, Screen, Title } from '../../../src/ui';

/** FR-2.5: every room with bed boxes; filter by floor and status. */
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

  return (
    <Screen>
      <Title>{t('rooms.title')}</Title>
      <PropertySwitcher properties={properties} selectedId={property?.id ?? null} allowAll={false} />
      {grid.isLoading ? (
        <Loading />
      ) : grid.error ? (
        <ErrorBanner message={errorMessage(t, grid.error)} onRetry={() => grid.refetch()} retryLabel={t('common.retry')} />
      ) : rooms.length === 0 ? (
        <EmptyState
          icon="bed-outline"
          title={t('rooms.empty')}
          action={isOwner ? t('rooms.emptyAction') : undefined}
          onAction={() => router.push('/add-rooms')}
        />
      ) : (
        <>
          <Choice
            options={[
              { value: 'ALL' as const, label: t('rooms.filterAll') },
              { value: 'VACANT' as const, label: t('rooms.filterVacant') },
            ]}
            value={filter}
            onChange={setFilter}
          />
          {floors.length > 1 ? (
            <Choice options={[{ value: 'ALL', label: t('common.all') }, ...floors.map((f) => ({ value: f, label: f }))]} value={floor} onChange={setFloor} />
          ) : null}
          {shown.map((room) => (
            <RoomCard key={room.id} room={room} />
          ))}
          {isOwner ? <Button variant="secondary" icon="add" title={t('rooms.addRooms')} onPress={() => router.push('/add-rooms')} /> : null}
        </>
      )}
    </Screen>
  );
}
