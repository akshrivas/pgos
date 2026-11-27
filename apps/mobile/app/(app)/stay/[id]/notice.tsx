import { defaultExpectedCheckout, todayIST } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { CalendarX2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { DateField } from '../../../../src/features/DateField';
import { useProperties } from '../../../../src/features/queries';
import { api } from '../../../../src/lib/api';
import { errorMessage } from '../../../../src/lib/errors';
import type { Stay } from '../../../../src/lib/types';
import { useAuth } from '../../../../src/state/auth';
import { Button, Card, ErrorBanner, Screen, T } from '../../../../src/ui';

/** FR-3.7 give notice. */
export default function Notice() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const stay = useQuery({ queryKey: ['org', orgId, 'stay', id], queryFn: () => api<Stay>(`/stays/${id}`) });
  const properties = useProperties();
  const noticeDays = properties.data?.find((p) => p.id === stay.data?.property.id)?.settings.noticeDays ?? 30;
  const [noticeDate, setNoticeDate] = useState(todayIST());
  const [checkout, setCheckout] = useState<string | null>(null);
  const expected = checkout ?? defaultExpectedCheckout(noticeDate, noticeDays);

  const save = useMutation({
    mutationFn: () => api(`/stays/${id}/notice`, { method: 'POST', body: { noticeDate, expectedCheckoutDate: expected } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['org', orgId] });
      router.back();
    },
  });

  return (
    <Screen edges={['bottom']}>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <Card className="mb-5">
        <DateField label={t('stay.noticeDate')} value={noticeDate} onChange={(d) => setNoticeDate(d)} />
        <DateField key={expected} label={t('stay.checkoutDate')} value={expected} onChange={setCheckout} />
        <T className="text-[13px] leading-5 text-ink-muted">{t('stay.noticeHint', { days: noticeDays })}</T>
      </Card>
      <Button variant="brand" icon={CalendarX2} title={t('stay.confirmNotice')} onPress={() => save.mutate()} loading={save.isPending} />
    </Screen>
  );
}
