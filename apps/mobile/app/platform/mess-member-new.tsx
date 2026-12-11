import { formatINR, todayIST } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { BookOpen } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DateField } from '../../src/features/DateField';
import { messKey, messPath, rupeesToPaise, type MessPlan } from '../../src/features/mess';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { uuid } from '../../src/lib/uuid';
import { Button, Card, Choice, EmptyState, ErrorBanner, Field, Loading, Screen, Section, T } from '../../src/ui';

/** Add a member (MS-1): the first month or the meal card is billed at once. */
export default function MessMemberNew() {
  const { t } = useTranslation();
  const { pid } = useLocalSearchParams<{ pid: string }>();
  const qc = useQueryClient();
  const plans = useQuery({ queryKey: messKey(pid, 'plans'), queryFn: () => api<MessPlan[]>(messPath(pid, '/plans')) });
  const active = (plans.data ?? []).filter((p) => p.active);
  const [f, setF] = useState({ name: '', phone: '', guardianName: '', guardianPhone: '', address: '', price: '' });
  const [planId, setPlanId] = useState<string | null>(null);
  const [startDate, setStartDate] = useState(todayIST());
  const idem = useMemo(() => uuid(), []);
  const plan = active.find((p) => p.id === planId) ?? active[0];

  const save = useMutation({
    mutationFn: () =>
      api<{ id: string }>(messPath(pid, '/members'), {
        method: 'POST',
        idempotencyKey: idem,
        body: { ...f, price: undefined, planId: plan!.id, startDate, pricePaise: f.price.trim() ? rupeesToPaise(f.price) : null },
      }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['mess', pid] });
      router.replace({ pathname: '/platform/mess-member', params: { pid, id: r.id } });
    },
  });

  if (plans.isLoading) return <Loading />;
  if (!active.length) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState icon={BookOpen} title={t('mess.needPlan')} hint={t('mess.startHint')} action={t('mess.addPlan')} onAction={() => router.replace({ pathname: '/platform/mess-plans', params: { pid } })} />
      </Screen>
    );
  }
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const ok = f.name.trim().length >= 2 && f.phone.replace(/\D/g, '').length >= 10 && (!f.price.trim() || rupeesToPaise(f.price) !== null);

  return (
    <Screen edges={['bottom']}>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <Section title={t('mess.studentSection')}>
        <Card>
          <Field label={t('mess.name')} value={f.name} onChangeText={set('name')} autoCapitalize="words" />
          <Field label={t('mess.phone')} value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" prefix="+91" placeholder="98765 43210" />
          <Field label={t('mess.address')} hint={t('mess.addressHint')} value={f.address} onChangeText={set('address')} />
          <Field label={t('mess.parentName')} value={f.guardianName} onChangeText={set('guardianName')} autoCapitalize="words" />
          <Field label={t('mess.parentPhone')} hint={t('mess.parentHint')} value={f.guardianPhone} onChangeText={set('guardianPhone')} keyboardType="phone-pad" prefix="+91" />
        </Card>
      </Section>
      <Section title={t('mess.planSection')}>
        <Card>
          <Choice variant="chips" options={active.map((p) => ({ value: p.id, label: `${p.name} · ${formatINR(p.pricePaise)}` }))} value={plan!.id} onChange={setPlanId} />
          <Field label={t('mess.customPrice')} hint={t('mess.customPriceHint', { amount: formatINR(plan!.pricePaise) })} value={f.price} onChangeText={set('price')} keyboardType="number-pad" prefix="₹" />
          <DateField label={t('mess.startDate')} value={startDate} onChange={setStartDate} />
          <T className="text-[13px] leading-5 text-ink-muted">{plan!.kind === 'PACK' ? t('mess.cardBillHint', { count: plan!.mealCount ?? 0 }) : t('mess.monthBillHint')}</T>
        </Card>
      </Section>
      <Button title={t('mess.saveMember')} disabled={!ok} loading={save.isPending} onPress={() => save.mutate()} />
    </Screen>
  );
}
