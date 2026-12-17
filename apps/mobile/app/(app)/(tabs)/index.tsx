import { formatDisplayDate, formatINR, todayIST } from '@pgos/shared';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { BedDouble, BellRing, CalendarClock, CheckCheck, ChevronRight, DoorOpen, IndianRupee, Receipt, Share2, UserPlus, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Alert, Linking, Pressable, View } from 'react-native';
import { OutboxBanner } from '../../../src/features/OutboxBanner';
import { PropertySwitcher } from '../../../src/features/PropertySwitcher';
import { useDashboard, useRoomGrid, useSelectedProperty } from '../../../src/features/queries';
import { RoomCard } from '../../../src/features/RoomCard';
import { vacancyShareUrl } from '../../../src/features/vacancy';
import { WebsiteSetupCard } from '../../../src/features/WebsiteSetupCard';
import { errorMessage } from '../../../src/lib/errors';
import { useAuth, useIsOwner } from '../../../src/state/auth';
import { Avatar, Card, colors, EmptyState, ErrorBanner, IconTile, Loading, Num, Pill, ProgressBar, Screen, Section, Stat, T, tap, type Tone } from '../../../src/ui';

function greetingKey(now = new Date()): 'today.morning' | 'today.afternoon' | 'today.evening' {
  const h = new Date(now.getTime() + 5.5 * 3600_000).getUTCHours(); // IST
  return h < 12 ? 'today.morning' : h < 17 ? 'today.afternoon' : 'today.evening';
}

function QuickAction({ icon, label, tone, onPress }: { icon: LucideIcon; label: string; tone: Tone; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tap();
        onPress();
      }}
      className="flex-1 items-center rounded-2xl border border-line bg-surface px-1 py-3.5 active:bg-surface-sunken"
    >
      <IconTile icon={icon} tone={tone} size={40} />
      <T w="medium" numberOfLines={2} className="mt-2 text-center text-xs leading-4 text-ink-soft">
        {label}
      </T>
    </Pressable>
  );
}

function ActionRow({ icon, tone, title, cta, onPress }: { icon: LucideIcon; tone: Tone; title: string; cta?: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      className="min-h-[60px] flex-row items-center border-b border-line px-4 py-3 active:bg-surface-sunken"
    >
      <IconTile icon={icon} tone={tone} size={36} />
      <T w="medium" className="ml-3 flex-1 text-[15px]">
        {title}
      </T>
      {cta ? (
        <T w="semibold" className="text-sm text-brand">
          {cta}
        </T>
      ) : (
        <ChevronRight size={18} color={colors.ink.faint} />
      )}
    </Pressable>
  );
}

/**
 * FR-8 Today. Beds and occupancy (FR-8.3) are live; money (FR-8.2) and the
 * action list (FR-8.1) fill in once payments arrive (weeks 4–5).
 */
export default function Today() {
  const { t, i18n } = useTranslation();
  const user = useAuth((s) => s.user);
  const isOwner = useIsOwner();
  const { property, properties, isAll } = useSelectedProperty(true);
  const grid = useRoomGrid(isAll ? null : property?.id);
  const dash = useDashboard(isAll ? null : property?.id);
  const money = dash.data?.money;
  const actions = dash.data?.actions;
  const soon = () => Alert.alert(t('common.comingSoon'));

  const occ = grid.data?.occupancy;
  const filled = occ ? occ.occupiedBeds + occ.noticeBeds : 0;
  const shareUrl = property && grid.data && user ? vacancyShareUrl(property, grid.data, user.phone, i18n.language === 'hi' ? 'hi' : 'en') : null;
  const firstName = user?.name?.split(' ')[0] ?? '';

  return (
    <Screen>
      <View className="mb-6 mt-3 flex-row items-center justify-between">
        <View className="flex-1">
          <T className="text-sm text-ink-muted">{formatDisplayDate(todayIST())}</T>
          <T w="bold" className="mt-0.5 text-[26px]" style={{ letterSpacing: -0.6 }}>
            {t(greetingKey())}, {firstName}
          </T>
        </View>
        <Pressable onPress={() => router.push('/more')}>
          <Avatar name={user?.name ?? ''} size={44} />
        </Pressable>
      </View>

      <PropertySwitcher properties={properties} selectedId={isAll ? null : property?.id ?? null} allowAll />
      <OutboxBanner />

      {/* Hero: money this month (FR-8.2) */}
      <LinearGradient
        colors={['#0B1220', '#0F2A24', colors.brand.deep]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ borderRadius: 24, padding: 20, marginBottom: 24 }}
      >
        <View className="flex-row items-center justify-between">
          <T w="medium" className="text-[13px] text-white/60">
            {t('today.collectedThisMonth')}
          </T>
          <View className="rounded-full bg-white/10 px-2.5 py-1">
            <T w="semibold" className="text-[11px] text-white/80">
              {property?.name ?? t('common.all')}
            </T>
          </View>
        </View>
        <Num className="mt-2 text-[40px] leading-[48px] text-white" style={{ letterSpacing: -1.5 }}>
          {formatINR(money?.collectedPaise ?? 0)}
        </Num>
        <View className="my-5 h-px bg-white/10" />
        <View className="flex-row">
          <Stat light label={t('today.pending')} value={formatINR(money?.pendingPaise ?? 0)} />
          <Stat light label={t('today.depositsHeld')} value={formatINR(money?.depositsHeldPaise ?? 0)} />
          {isOwner ? <Stat light label={t('today.profit')} value={formatINR(money?.profitPaise ?? 0)} /> : null}
        </View>
        {occ ? (
          <View className="mt-5">
            <View className="mb-2 flex-row justify-between">
              <T w="medium" className="text-xs text-white/60">
                {t('today.occupancyLabel')}
              </T>
              <T w="semibold" className="text-xs text-white">
                {t('today.bedsFilled', { filled, total: occ.activeBeds })}
              </T>
            </View>
            <ProgressBar value={occ.occupancyPct} tone="light" height={6} />
          </View>
        ) : null}
      </LinearGradient>

      {isOwner && !isAll && property && grid.data ? <WebsiteSetupCard propertyId={property.id} hasRooms={grid.data.rooms.length > 0} /> : null}

      <Section title={t('today.quickActions')}>
        <View className="flex-row gap-2.5">
          <QuickAction icon={IndianRupee} tone="brand" label={t('collect.button')} onPress={() => router.push('/collect')} />
          <QuickAction icon={UserPlus} tone="info" label={t('today.addTenant')} onPress={() => router.push('/tenant-new')} />
          <QuickAction icon={Share2} tone="notice" label={t('today.shareBeds')} onPress={() => (shareUrl ? Linking.openURL(shareUrl) : soon())} />
          <QuickAction icon={Receipt} tone="ink" label={t('today.addExpense')} onPress={() => router.push('/add-expense')} />
        </View>
      </Section>

      <Section title={t('today.actions')}>
        {actions && (actions.dues.count || actions.checkoutsIn7Days || actions.noticesGiven || actions.expensesAwaitingApproval) ? (
          <Card padded={false} className="overflow-hidden">
            {actions.dues.count ? (
              <ActionRow
                icon={BellRing}
                tone="notice"
                title={t('today.dueCard', { count: actions.dues.count, amount: formatINR(actions.dues.amountPaise) })}
                cta={t('moneyTab.remindAll')}
                onPress={() => router.push('/remind')}
              />
            ) : null}
            {actions.checkoutsIn7Days ? <ActionRow icon={DoorOpen} tone="info" title={t('today.checkoutsSoon', { count: actions.checkoutsIn7Days })} onPress={() => router.push('/tenants')} /> : null}
            {actions.noticesGiven ? <ActionRow icon={CalendarClock} tone="ink" title={t('today.noticesGiven', { count: actions.noticesGiven })} onPress={() => router.push('/tenants')} /> : null}
            {actions.expensesAwaitingApproval ? <ActionRow icon={Receipt} tone="blocked" title={t('today.approvals', { count: actions.expensesAwaitingApproval })} onPress={() => router.push({ pathname: '/money', params: { tab: 'expenses' } })} /> : null}
          </Card>
        ) : (
          <Card className="flex-row items-center">
            <IconTile icon={CheckCheck} tone="brand" size={44} />
            <View className="ml-3.5 flex-1">
              <T w="semibold" className="text-[15px]">
                {t('today.allClear')}
              </T>
              <T className="mt-0.5 text-[13px] leading-5 text-ink-muted">{t('today.allClearHint')}</T>
            </View>
          </Card>
        )}
      </Section>

      <Section title={t('today.roomsPreview')} action={grid.data?.rooms.length ? t('common.viewAll') : undefined} onAction={() => router.push('/rooms')}>
        {isAll ? (
          <Card>
            <T className="text-sm text-ink-muted">{t('common.comingSoon')}</T>
          </Card>
        ) : grid.isLoading ? (
          <Loading />
        ) : grid.error ? (
          <ErrorBanner message={errorMessage(t, grid.error)} onRetry={() => grid.refetch()} retryLabel={t('common.retry')} />
        ) : grid.data && grid.data.rooms.length > 0 ? (
          <>
            <View className="mb-3 flex-row gap-2">
              <Pill tone="occupied" dot label={`${occ!.occupiedBeds} ${t('bed.OCCUPIED')}`} />
              <Pill tone="vacant" dot label={`${occ!.vacantBeds} ${t('bed.VACANT')}`} />
              {occ!.noticeBeds ? <Pill tone="notice" dot label={`${occ!.noticeBeds} ${t('bed.NOTICE')}`} /> : null}
              {occ!.blockedBeds ? <Pill tone="blocked" dot label={`${occ!.blockedBeds} ${t('bed.BLOCKED')}`} /> : null}
            </View>
            {grid.data.rooms.slice(0, 3).map((room) => (
              <RoomCard key={room.id} room={room} propertyId={property?.id} />
            ))}
          </>
        ) : (
          <EmptyState
            icon={BedDouble}
            title={t('rooms.empty')}
            hint={t('today.setupRooms')}
            action={isOwner ? t('rooms.emptyAction') : undefined}
            onAction={() => router.push('/add-rooms')}
          />
        )}
      </Section>
    </Screen>
  );
}
