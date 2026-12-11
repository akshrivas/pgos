import { formatDisplayDate, formatINR } from '@pgos/shared';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { IndianRupee, PackageCheck, Plus, Shirt, Tags, Users, WashingMachine } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { laundryKey, laundryPath, type LaundryHome } from '../../src/features/laundry';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { Button, Card, colors, EmptyState, ErrorBanner, Header, IconTile, Loading, Num, Screen, Stat, T, tap, type LucideIcon } from '../../src/ui';

function Tile({ icon, title, hint, onPress, tone = 'brand' }: { icon: LucideIcon; title: string; hint: string; onPress: () => void; tone?: 'brand' | 'notice' | 'info' | 'ink' }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tap();
        onPress();
      }}
      className="mb-3 w-[48.5%]"
    >
      <Card className="min-h-[118px]">
        <IconTile icon={icon} tone={tone} size={40} />
        <T w="semibold" className="mt-3 text-[15px]">
          {title}
        </T>
        <T className="mt-0.5 text-[12px] leading-4 text-ink-muted">{hint}</T>
      </Card>
    </Pressable>
  );
}

/** Laundry Manager home (LD-3): clothes to wash, ready to hand over, late, dues. */
export default function LaundryHomeScreen() {
  const { t } = useTranslation();
  const { pid } = useLocalSearchParams<{ pid: string }>();
  const q = useQuery({ queryKey: laundryKey(pid, 'home'), queryFn: () => api<LaundryHome>(laundryPath(pid, '/home')) });
  const go = (pathname: string, params: Record<string, string> = {}) => router.push({ pathname: pathname as never, params: { pid, ...params } });
  const h = q.data;

  const Big = ({ value, label, status }: { value: number; label: string; status: string }) => (
    <Pressable className="flex-1" onPress={() => go('/platform/laundry-orders', { status })}>
      <Num className="text-[44px] text-white" style={{ letterSpacing: -1.5 }}>
        {value}
      </Num>
      <T w="medium" className="text-[13px] text-white/80">
        {label}
      </T>
    </Pressable>
  );

  return (
    <Screen>
      <Header title={h?.business.name ?? t('laundry.title')} subtitle={t('laundry.title')} />
      {q.error ? <ErrorBanner message={errorMessage(t, q.error)} onRetry={() => void q.refetch()} retryLabel={t('common.retry')} /> : null}
      {q.isLoading || !h ? (
        <Loading />
      ) : h.activeServices === 0 ? (
        <EmptyState icon={WashingMachine} title={t('laundry.startTitle')} hint={t('laundry.startHint')} action={t('laundry.setPrices')} onAction={() => go('/platform/laundry-prices')} />
      ) : (
        <>
          <View className="mb-4 rounded-3xl p-5" style={{ backgroundColor: colors.brand.DEFAULT }}>
            <T w="medium" className="text-[13px] text-white/70">
              {t('laundry.todayLine', { date: formatDisplayDate(h.date) })}
            </T>
            <View className="mt-3 flex-row">
              <Big value={h.received} label={t('laundry.toWash')} status="RECEIVED" />
              <Big value={h.ready} label={t('laundry.readyToGive')} status="READY" />
            </View>
            <View className="mt-4 rounded-2xl bg-white/10 px-4 py-3">
              <T className="text-[13px] text-white/90">
                {h.late > 0 ? t('laundry.lateLine', { count: h.late, done: h.deliveredToday }) : t('laundry.onTimeLine', { done: h.deliveredToday })}
              </T>
            </View>
          </View>

          <Button icon={Plus} title={t('laundry.newOrder')} onPress={() => go('/platform/laundry-order-new')} />
          <View className="h-3" />

          <Card className="mb-4 flex-row">
            <Stat label={t('laundry.customers')} value={String(h.customers)} />
            <Stat label={t('mess.dueStat', { count: h.dueCount })} value={formatINR(h.duePaise)} tone={h.duePaise > 0 ? 'warn' : 'default'} />
            <Stat label={t('mess.collectedMonth')} value={formatINR(h.collectedThisMonthPaise)} tone="good" />
          </Card>

          <View className="flex-row flex-wrap justify-between">
            <Tile icon={Shirt} title={t('laundry.ordersTitle')} hint={t('laundry.ordersHint')} onPress={() => go('/platform/laundry-orders')} />
            <Tile icon={IndianRupee} tone="notice" title={t('mess.duesTitle')} hint={t('mess.duesHint')} onPress={() => go('/platform/laundry-dues')} />
            <Tile icon={Users} tone="info" title={t('laundry.customersTitle')} hint={t('laundry.customersHint')} onPress={() => go('/platform/laundry-customers')} />
            <Tile icon={Tags} tone="ink" title={t('laundry.pricesTitle')} hint={t('laundry.pricesHint')} onPress={() => go('/platform/laundry-prices')} />
          </View>
          <Button variant="secondary" icon={IndianRupee} title={t('mess.collect')} onPress={() => go('/platform/laundry-pay')} />
          {h.ready > 0 ? <Button variant="ghost" icon={PackageCheck} title={t('laundry.giveBack', { count: h.ready })} onPress={() => go('/platform/laundry-orders', { status: 'READY' })} /> : null}
        </>
      )}
    </Screen>
  );
}
