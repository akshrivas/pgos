import { addDays, formatDisplayDate, todayIST, waMeUrl, type Meal } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { Check, MessageCircle, Moon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, View } from 'react-native';
import { messKey, messPath, type MessDay } from '../../src/features/mess';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { Button, Card, Choice, colors, EmptyState, ErrorBanner, Field, Loading, Num, Pill, Screen, Section, T, tap } from '../../src/ui';

type Member = MessDay['members'][number];

/** One meal chip. Monthly: tap marks leave. Card: tap punches the meal as served. */
function MealChip({ label, state, onPress }: { label: string; state: 'eating' | 'leave' | 'served' | 'open'; onPress: () => void }) {
  const style = {
    eating: { bg: colors.brand.soft, fg: colors.brand.DEFAULT, border: colors.brand.soft },
    served: { bg: colors.brand.DEFAULT, fg: '#fff', border: colors.brand.DEFAULT },
    open: { bg: colors.surface.DEFAULT, fg: colors.ink.soft, border: colors.line.strong },
    leave: { bg: colors.surface.sunken, fg: colors.ink.muted, border: colors.surface.sunken },
  }[state];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: state === 'eating' || state === 'served' }}
      onPress={() => {
        tap();
        onPress();
      }}
      style={{ backgroundColor: style.bg, borderColor: style.border }}
      className="mr-2 min-h-10 flex-row items-center rounded-full border px-3.5"
    >
      {state === 'served' ? <Check size={14} color="#fff" strokeWidth={3} style={{ marginRight: 4 }} /> : state === 'leave' ? <Moon size={13} color={style.fg} style={{ marginRight: 4 }} /> : null}
      <T w="semibold" className="text-[13px]" style={{ color: style.fg, textDecorationLine: state === 'leave' ? 'line-through' : 'none' }}>
        {label}
      </T>
    </Pressable>
  );
}

/** The day sheet (MS-2): who eats what, leave, card punches, and today's menu. */
export default function MessDayScreen() {
  const { t } = useTranslation();
  const { pid } = useLocalSearchParams<{ pid: string }>();
  const qc = useQueryClient();
  const today = todayIST();
  const [date, setDate] = useState(today);
  const [search, setSearch] = useState('');
  const key = messKey(pid, 'day', date);
  const q = useQuery({ queryKey: key, queryFn: () => api<MessDay>(messPath(pid, `/day?date=${date}`)) });
  const [menu, setMenu] = useState<Record<Meal, string>>({ BREAKFAST: '', LUNCH: '', DINNER: '' });
  useEffect(() => {
    if (q.data) setMenu(Object.fromEntries(q.data.menu.map((m) => [m.meal, m.text])) as Record<Meal, string>);
  }, [q.data]);

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: key }), qc.invalidateQueries({ queryKey: messKey(pid, 'home') })]);
  const leave = useMutation({
    mutationFn: (v: { memberId: string; meals: Meal[] }) => api(messPath(pid, '/leave'), { method: 'PUT', body: { ...v, date } }),
    onSuccess: refresh,
  });
  const punch = useMutation({
    mutationFn: (v: { memberId: string; meal: Meal; served: boolean }) => api(messPath(pid, '/punch'), { method: 'PUT', body: { ...v, date } }),
    onSuccess: refresh,
  });
  const saveMenu = useMutation({
    mutationFn: async () => {
      for (const meal of q.data!.meals) await api(messPath(pid, '/menu'), { method: 'PUT', body: { date, meal, text: menu[meal] ?? '' } });
      return api<MessDay>(messPath(pid, `/day?date=${date}`));
    },
    onSuccess: (d) => {
      qc.setQueryData(key, d);
      void Linking.openURL(waMeUrl(null, d.menuShare));
    },
  });

  const toggle = (m: Member, meal: Meal) => {
    if (m.kind === 'PACK' && date === today) {
      punch.mutate({ memberId: m.id, meal, served: !m.served.includes(meal) });
      return;
    }
    const next = m.leave.includes(meal) ? m.leave.filter((x) => x !== meal) : [...m.leave, meal];
    leave.mutate({ memberId: m.id, meals: next });
  };
  const err = q.error ?? leave.error ?? punch.error ?? saveMenu.error;
  const d = q.data;
  const list = (d?.members ?? []).filter((m) => !search.trim() || m.name.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <Screen edges={['bottom']}>
      <Choice
        options={[
          { value: today, label: t('mess.today') },
          { value: addDays(today, 1), label: t('mess.tomorrow') },
        ]}
        value={date}
        onChange={setDate}
      />
      {err ? <ErrorBanner message={errorMessage(t, err)} /> : null}
      {!d ? (
        <Loading />
      ) : (
        <>
          <Card className="mb-4 flex-row">
            {d.meals.map((m) => (
              <View key={m} className="flex-1">
                <T w="medium" className="text-xs text-ink-muted">
                  {t(`mess.meals.${m}`)}
                </T>
                <Num className="mt-1 text-[28px]">{d.counts[m]}</Num>
              </View>
            ))}
          </Card>
          <T className="mb-3 text-[13px] leading-5 text-ink-muted">{date === today ? t('mess.sheetHintToday') : t('mess.sheetHintTomorrow', { date: formatDisplayDate(date) })}</T>
          {d.members.length > 8 ? <Field label={t('mess.search')} value={search} onChangeText={setSearch} placeholder={t('mess.searchPlaceholder')} /> : null}
          {list.length === 0 ? (
            <EmptyState icon={Moon} title={t('mess.noMembersDay')} />
          ) : (
            list.map((m) => (
              <Card key={m.id} className="mb-2.5">
                <View className="flex-row items-center">
                  <View className="flex-1">
                    <T w="semibold" className="text-[15px]">
                      {m.name}
                    </T>
                    <T className="text-[12px] text-ink-muted" numberOfLines={1}>
                      {[m.planName, m.address].filter(Boolean).join(' · ')}
                    </T>
                  </View>
                  {m.mealsLeft !== null ? <Pill tone={m.mealsLeft <= 3 ? 'notice' : 'ink'} caps={false} label={t('mess.mealsLeft', { count: m.mealsLeft })} /> : null}
                </View>
                <View className="mt-3 flex-row flex-wrap">
                  {m.meals.map((meal) => (
                    <MealChip
                      key={meal}
                      label={t(`mess.meals.${meal}`)}
                      state={m.leave.includes(meal) ? 'leave' : m.kind === 'PACK' && date === today ? (m.served.includes(meal) ? 'served' : 'open') : 'eating'}
                      onPress={() => toggle(m, meal)}
                    />
                  ))}
                </View>
              </Card>
            ))
          )}

          <Section title={t('mess.menuTitle')}>
            <Card>
              {d.meals.map((meal) => (
                <Field key={meal} label={t(`mess.meals.${meal}`)} value={menu[meal] ?? ''} onChangeText={(v) => setMenu({ ...menu, [meal]: v })} placeholder={t('mess.menuPlaceholder')} />
              ))}
              <Button variant="brand" icon={MessageCircle} title={t('mess.menuShare')} loading={saveMenu.isPending} onPress={() => saveMenu.mutate()} />
            </Card>
          </Section>
        </>
      )}
    </Screen>
  );
}
