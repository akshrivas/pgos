import { formatINR } from '@pgos/shared';
import { router } from 'expo-router';
import { Linking, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { PropertySwitcher } from '../../../src/features/PropertySwitcher';
import { useRoomGrid, useSelectedProperty } from '../../../src/features/queries';
import { RoomCard } from '../../../src/features/RoomCard';
import { vacancyShareUrl } from '../../../src/features/vacancy';
import { errorMessage } from '../../../src/lib/errors';
import { useAuth, useIsOwner } from '../../../src/state/auth';
import { Button, Card, EmptyState, ErrorBanner, Loading, Muted, Screen, Stat, Subtitle, Title } from '../../../src/ui';

/**
 * FR-8 Today. Week 1 shows beds and occupancy (FR-8.3) from the room grid;
 * actions (FR-8.1) and money (FR-8.2) arrive with the money core (week 4–5).
 */
export default function Today() {
  const { t, i18n } = useTranslation();
  const user = useAuth((s) => s.user);
  const isOwner = useIsOwner();
  const { property, properties, isAll } = useSelectedProperty(true);
  const grid = useRoomGrid(isAll ? null : property?.id);

  const shareUrl = property && grid.data && user ? vacancyShareUrl(property, grid.data, user.phone, i18n.language === 'hi' ? 'hi' : 'en') : null;

  return (
    <Screen>
      <Title>{t('today.greeting', { name: user?.name ?? '' })}</Title>
      <PropertySwitcher properties={properties} selectedId={isAll ? null : property?.id ?? null} allowAll />

      <Subtitle>{t('today.actions')}</Subtitle>
      <Card>
        <Muted>{t('today.noActions')}</Muted>
      </Card>

      <Subtitle>{t('today.money')}</Subtitle>
      <Card>
        <View className="flex-row flex-wrap">
          <Stat label={t('today.billed')} value={formatINR(0)} />
          <Stat label={t('today.collected')} value={formatINR(0)} tone="good" />
          <Stat label={t('today.pending')} value={formatINR(0)} tone="warn" />
          <Stat label={t('today.expenses')} value={formatINR(0)} />
          {isOwner ? <Stat label={t('today.profit')} value={formatINR(0)} /> : null}
          <Stat label={t('today.depositsHeld')} value={formatINR(0)} />
        </View>
      </Card>

      <Subtitle>{t('today.beds')}</Subtitle>
      {isAll ? (
        <Muted>{t('common.comingSoon')}</Muted>
      ) : grid.isLoading ? (
        <Loading />
      ) : grid.error ? (
        <ErrorBanner message={errorMessage(t, grid.error)} onRetry={() => grid.refetch()} retryLabel={t('common.retry')} />
      ) : grid.data && grid.data.rooms.length > 0 ? (
        <>
          <Card>
            <Text className="text-3xl font-bold text-ink">
              {grid.data.occupancy.occupiedBeds + grid.data.occupancy.noticeBeds}
              <Text className="text-lg font-normal text-ink-muted"> / {grid.data.occupancy.activeBeds}</Text>
            </Text>
            <Muted>{t('today.occupancy', { pct: grid.data.occupancy.occupancyPct })}</Muted>
            {shareUrl ? (
              <View className="mt-3">
                <Button variant="secondary" icon="logo-whatsapp" title={t('today.shareVacant')} onPress={() => Linking.openURL(shareUrl)} />
              </View>
            ) : null}
          </Card>
          {grid.data.rooms.slice(0, 4).map((room) => (
            <RoomCard key={room.id} room={room} />
          ))}
        </>
      ) : (
        <EmptyState
          icon="bed-outline"
          title={t('rooms.empty')}
          hint={t('today.setupRooms')}
          action={isOwner ? t('rooms.emptyAction') : undefined}
          onAction={() => router.push('/add-rooms')}
        />
      )}
    </Screen>
  );
}
