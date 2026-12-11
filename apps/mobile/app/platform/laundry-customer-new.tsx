import { formatINR, formatKg } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { laundryKey, laundryPath, type LaundryPlanRow } from '../../src/features/laundry';
import { rupeesToPaise } from '../../src/features/mess';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { uuid } from '../../src/lib/uuid';
import { Button, Card, Choice, ErrorBanner, Field, Screen, Section, T } from '../../src/ui';

/** Add a customer (LD-1), optionally on a monthly plan (billed from today). */
export default function LaundryCustomerNewScreen() {
  const { t } = useTranslation();
  const { pid, then } = useLocalSearchParams<{ pid: string; then?: string }>();
  const qc = useQueryClient();
  const plans = useQuery({ queryKey: laundryKey(pid, 'plans'), queryFn: () => api<LaundryPlanRow[]>(laundryPath(pid, '/plans')) });
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [planId, setPlanId] = useState<string>('none');
  const [price, setPrice] = useState('');
  const idem = useMemo(() => uuid(), []);
  const active = (plans.data ?? []).filter((p) => p.active);
  const plan = active.find((p) => p.id === planId);

  const save = useMutation({
    mutationFn: () =>
      api<{ id: string }>(laundryPath(pid, '/customers'), {
        method: 'POST',
        idempotencyKey: idem,
        body: { name, phone, address, planId: plan?.id ?? null, pricePaise: plan && price.trim() ? rupeesToPaise(price) : null },
      }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['laundry', pid] });
      if (then === 'order') router.replace({ pathname: '/platform/laundry-order-new', params: { pid, customerId: r.id } });
      else router.replace({ pathname: '/platform/laundry-customer', params: { pid, id: r.id } });
    },
  });

  return (
    <Screen edges={['bottom']}>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <Card className="mb-4">
        <Field label={t('mess.name')} value={name} onChangeText={setName} autoCapitalize="words" />
        <Field label={t('mess.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" prefix="+91" />
        <Field label={t('mess.address')} value={address} onChangeText={setAddress} hint={t('laundry.addressHint')} />
      </Card>
      {active.length ? (
        <Section title={t('laundry.planSection')}>
          <Card>
            <Choice
              variant="chips"
              options={[{ value: 'none', label: t('laundry.payPerOrder') }, ...active.map((p) => ({ value: p.id, label: `${p.name} · ${formatINR(p.pricePaise)}` }))]}
              value={planId}
              onChange={setPlanId}
            />
            {plan ? (
              <>
                <Field label={t('mess.customPrice')} value={price} onChangeText={setPrice} keyboardType="number-pad" prefix="₹" hint={t('mess.customPriceHint', { amount: formatINR(plan.pricePaise) })} />
                <T className="text-[13px] leading-5 text-ink-muted">{t('laundry.planBillHint', { kg: formatKg(plan.quotaGrams) })}</T>
              </>
            ) : (
              <T className="text-[13px] leading-5 text-ink-muted">{t('laundry.payPerOrderHint')}</T>
            )}
          </Card>
        </Section>
      ) : null}
      <Button title={then === 'order' ? t('laundry.saveAndOrder') : t('laundry.saveCustomer')} disabled={name.trim().length < 2 || phone.replace(/\D/g, '').length < 10} loading={save.isPending} onPress={() => save.mutate()} />
    </Screen>
  );
}
