import { addDays, parseRupees, todayIST } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { TrendingUp } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DateField } from '../../../../src/features/DateField';
import { api } from '../../../../src/lib/api';
import { errorMessage } from '../../../../src/lib/errors';
import { useAuth } from '../../../../src/state/auth';
import { Button, Card, ErrorBanner, Field, Screen, T } from '../../../../src/ui';

/** FR-3.6 rent change: applies from the next charge generated. */
export default function RentChange() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const [rent, setRent] = useState('');
  const [date, setDate] = useState(addDays(todayIST(), 1));
  const rentPaise = parseRupees(rent);

  const save = useMutation({
    mutationFn: () => api(`/stays/${id}/rent-change`, { method: 'POST', body: { rentPaise, effectiveDate: date } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['org', orgId] });
      router.back();
    },
  });

  return (
    <Screen edges={['bottom']}>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <Card className="mb-5">
        <Field label={t('tenant.rent')} prefix="₹" keyboardType="number-pad" value={rent} onChangeText={setRent} placeholder="7,500" />
        <DateField label={t('stay.effective')} value={date} onChange={setDate} />
        <T className="text-[13px] leading-5 text-ink-muted">{t('stay.rentHint')}</T>
      </Card>
      <Button variant="brand" icon={TrendingUp} title={t('stay.confirmRent')} onPress={() => save.mutate()} loading={save.isPending} disabled={!rentPaise || rentPaise <= 0} />
    </Screen>
  );
}
