import { formatINR, MEALS, type Meal, type MessPlanKind } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { messKey, messPath, rupeesToPaise, type MessHome, type MessPlan } from '../../src/features/mess';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { Button, Card, Checkbox, Choice, ErrorBanner, Field, Loading, Pill, Screen, Section, T, tap } from '../../src/ui';

interface Draft {
  id: string | null;
  name: string;
  kind: MessPlanKind;
  price: string;
  meals: Meal[];
  mealCount: string;
  active: boolean;
}
const blank: Draft = { id: null, name: '', kind: 'MONTHLY', price: '', meals: ['LUNCH', 'DINNER'], mealCount: '30', active: true };

/** Plans (monthly or meal card) and the UPI ID shown on reminders (MS-1). */
export default function MessPlansScreen() {
  const { t } = useTranslation();
  const { pid } = useLocalSearchParams<{ pid: string }>();
  const qc = useQueryClient();
  const plans = useQuery({ queryKey: messKey(pid, 'plans'), queryFn: () => api<MessPlan[]>(messPath(pid, '/plans')) });
  const home = useQuery({ queryKey: messKey(pid, 'home'), queryFn: () => api<MessHome>(messPath(pid, '/home')) });
  const [d, setD] = useState<Draft | null>(null);
  const [upi, setUpi] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (x: Draft) =>
      api(messPath(pid, x.id ? `/plans/${x.id}` : '/plans'), {
        method: x.id ? 'PUT' : 'POST',
        body: { name: x.name, kind: x.kind, pricePaise: rupeesToPaise(x.price), meals: MEALS.filter((m) => x.meals.includes(m)), mealCount: x.kind === 'PACK' ? Number(x.mealCount) || null : null, active: x.active },
      }),
    onSuccess: () => {
      setD(null);
      void qc.invalidateQueries({ queryKey: ['mess', pid] });
    },
  });
  const saveUpi = useMutation({
    mutationFn: (v: string) => api(messPath(pid, '/settings'), { method: 'PUT', body: { upiId: v } }),
    onSuccess: () => {
      setUpi(null);
      void qc.invalidateQueries({ queryKey: messKey(pid, 'home') });
    },
  });

  if (plans.isLoading) return <Loading />;
  const upiValue = upi ?? home.data?.upiId ?? '';
  const ok = d && d.name.trim().length >= 2 && rupeesToPaise(d.price) && d.meals.length > 0 && (d.kind === 'MONTHLY' || Number(d.mealCount) > 0);

  const editor = d ? (
    <Card className="mb-4">
      <T w="semibold" className="mb-3 text-[16px]">
        {d.id ? t('mess.editPlan') : t('mess.newPlan')}
      </T>
      <Field label={t('mess.planName')} value={d.name} onChangeText={(name) => setD({ ...d, name })} placeholder={t('mess.planNamePlaceholder')} />
      <Choice
        label={t('mess.planKind')}
        options={[
          { value: 'MONTHLY' as const, label: t('mess.kindMONTHLY') },
          { value: 'PACK' as const, label: t('mess.kindPACK') },
        ]}
        value={d.kind}
        onChange={(kind) => setD({ ...d, kind })}
      />
      <T className="-mt-2 mb-3 text-[12px] leading-5 text-ink-muted">{d.kind === 'MONTHLY' ? t('mess.kindMONTHLYHint') : t('mess.kindPACKHint')}</T>
      <T w="medium" className="mb-1.5 text-[13px] text-ink-soft">
        {t('mess.whichMeals')}
      </T>
      <View className="mb-4 flex-row gap-2">
        {MEALS.map((m) => {
          const on = d.meals.includes(m);
          return (
            <Pressable
              key={m}
              onPress={() => {
                tap();
                setD({ ...d, meals: on ? d.meals.filter((x) => x !== m) : [...d.meals, m] });
              }}
              className={`flex-1 items-center rounded-xl border py-3 ${on ? 'border-brand bg-brand-soft' : 'border-line-strong bg-surface'}`}
            >
              <T w="semibold" className={on ? 'text-brand' : 'text-ink-soft'}>
                {t(`mess.meals.${m}`)}
              </T>
            </Pressable>
          );
        })}
      </View>
      {d.kind === 'PACK' ? <Field label={t('mess.mealCount')} value={d.mealCount} onChangeText={(mealCount) => setD({ ...d, mealCount })} keyboardType="number-pad" /> : null}
      <Field label={d.kind === 'PACK' ? t('mess.cardPrice') : t('mess.monthPrice')} value={d.price} onChangeText={(price) => setD({ ...d, price })} keyboardType="number-pad" prefix="₹" />
      {d.id ? <Checkbox checked={d.active} onChange={(active) => setD({ ...d, active })} label={t('mess.planActive')} /> : null}
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <Button title={t('common.save')} disabled={!ok} loading={save.isPending} onPress={() => save.mutate(d)} />
      <Button variant="ghost" title={t('common.cancel')} onPress={() => setD(null)} />
    </Card>
  ) : null;

  return (
    <Screen edges={['bottom']}>
      {plans.error ? <ErrorBanner message={errorMessage(t, plans.error)} onRetry={() => void plans.refetch()} /> : null}
      {d && !d.id ? editor : null}
      {!d ? <Button icon={Plus} title={t('mess.addPlan')} onPress={() => setD(blank)} /> : null}
      <View className="h-3" />
      {(plans.data ?? []).map((p) =>
        d?.id === p.id ? (
          <View key={p.id}>{editor}</View>
        ) : (
          <Pressable
            key={p.id}
            onPress={() => {
              tap();
              setD({ id: p.id, name: p.name, kind: p.kind, price: String(p.pricePaise / 100), meals: p.meals, mealCount: String(p.mealCount ?? 30), active: p.active });
            }}
          >
            <Card className={`mb-3 ${p.active ? '' : 'opacity-60'}`}>
              <View className="flex-row items-center">
                <View className="flex-1">
                  <T w="semibold" className="text-[16px]">
                    {p.name}
                  </T>
                  <T className="text-[13px] text-ink-muted">
                    {p.meals.map((m) => t(`mess.meals.${m}`)).join(' + ')}
                    {p.kind === 'PACK' ? ` · ${t('mess.cardOf', { count: p.mealCount ?? 0 })}` : ` · ${t('mess.perMonth')}`}
                  </T>
                </View>
                <T w="bold" className="text-[17px]">
                  {formatINR(p.pricePaise)}
                </T>
              </View>
              <View className="mt-2 flex-row gap-2">
                <Pill tone="ink" caps={false} label={t('mess.planMembers', { count: p.members ?? 0 })} />
                {!p.active ? <Pill tone="notice" caps={false} label={t('mess.planOff')} /> : null}
              </View>
            </Card>
          </Pressable>
        ),
      )}

      <Section title={t('mess.upiTitle')}>
        <Card>
          <Field label={t('mess.upiId')} value={upiValue} onChangeText={setUpi} autoCapitalize="none" placeholder="name@upi" hint={t('mess.upiHint')} />
          {saveUpi.error ? <ErrorBanner message={errorMessage(t, saveUpi.error)} /> : null}
          <Button size="md" variant="secondary" title={t('common.save')} disabled={upi === null} loading={saveUpi.isPending} onPress={() => saveUpi.mutate(upiValue.trim())} />
        </Card>
      </Section>
    </Screen>
  );
}
