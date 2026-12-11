import { formatDisplayDate, formatINR, type Meal } from '@pgos/shared';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { BookOpen, ChefHat, ClipboardList, IndianRupee, Settings2, UserPlus, Users } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { messKey, messPath, type MessHome } from '../../src/features/mess';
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

/** Mess Manager home (MS-2): plates to cook today and tomorrow, dues, and the daily jobs. */
export default function MessHomeScreen() {
  const { t } = useTranslation();
  const { pid } = useLocalSearchParams<{ pid: string }>();
  const q = useQuery({ queryKey: messKey(pid, 'home'), queryFn: () => api<MessHome>(messPath(pid, '/home')) });
  const go = (pathname: string, params: Record<string, string> = {}) => router.push({ pathname: pathname as never, params: { pid, ...params } });
  const h = q.data;
  const meals: Meal[] = h && h.mealsServed.length ? h.mealsServed : ['LUNCH', 'DINNER'];

  return (
    <Screen>
      <Header title={h?.business.name ?? t('mess.title')} subtitle={t('mess.title')} />
      {q.error ? <ErrorBanner message={errorMessage(t, q.error)} onRetry={() => void q.refetch()} retryLabel={t('common.retry')} /> : null}
      {q.isLoading || !h ? (
        <Loading />
      ) : h.activePlans === 0 ? (
        <EmptyState icon={ChefHat} title={t('mess.startTitle')} hint={t('mess.startHint')} action={t('mess.addPlan')} onAction={() => go('/platform/mess-plans')} />
      ) : (
        <>
          <View className="mb-4 rounded-3xl p-5" style={{ backgroundColor: colors.brand.DEFAULT }}>
            <T w="medium" className="text-[13px] text-white/70">
              {t('mess.cookToday', { date: formatDisplayDate(h.date) })}
            </T>
            <View className="mt-3 flex-row">
              {meals.map((m) => (
                <View key={m} className="flex-1">
                  <Num className="text-[44px] text-white" style={{ letterSpacing: -1.5 }}>
                    {h.today[m]}
                  </Num>
                  <T w="medium" className="text-[13px] text-white/80">
                    {t(`mess.meals.${m}`)}
                  </T>
                </View>
              ))}
            </View>
            <View className="mt-4 rounded-2xl bg-white/10 px-4 py-3">
              <T className="text-[13px] text-white/90">{t('mess.tomorrowLine', { list: meals.map((m) => `${t(`mess.meals.${m}`)} ${h.tomorrow[m]}`).join(' · ') })}</T>
            </View>
          </View>

          <Card className="mb-4 flex-row">
            <Stat label={t('mess.members')} value={String(h.members)} />
            <Stat label={t('mess.dueStat', { count: h.dueCount })} value={formatINR(h.duePaise)} tone={h.duePaise > 0 ? 'warn' : 'default'} />
            <Stat label={t('mess.collectedMonth')} value={formatINR(h.collectedThisMonthPaise)} tone="good" />
          </Card>

          <View className="flex-row flex-wrap justify-between">
            <Tile icon={ClipboardList} title={t('mess.daySheet')} hint={t('mess.daySheetHint')} onPress={() => go('/platform/mess-day')} />
            <Tile icon={IndianRupee} tone="notice" title={t('mess.duesTitle')} hint={t('mess.duesHint')} onPress={() => go('/platform/mess-dues')} />
            <Tile icon={Users} tone="info" title={t('mess.membersTitle')} hint={t('mess.membersHint')} onPress={() => go('/platform/mess-members')} />
            <Tile icon={BookOpen} tone="ink" title={t('mess.plansTitle')} hint={t('mess.plansHint')} onPress={() => go('/platform/mess-plans')} />
          </View>
          <Button icon={UserPlus} title={t('mess.addMember')} onPress={() => go('/platform/mess-member-new')} />
          <Button variant="secondary" icon={IndianRupee} title={t('mess.collect')} onPress={() => go('/platform/mess-pay')} />
          <Button variant="ghost" icon={Settings2} title={t('mess.upiTitle')} onPress={() => go('/platform/mess-plans')} />
        </>
      )}
    </Screen>
  );
}
