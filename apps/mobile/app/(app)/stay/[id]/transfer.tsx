import { parseRupees, todayIST } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeftRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { BedPicker, vacantChoices, type BedChoice } from '../../../../src/features/BedPicker';
import { DateField } from '../../../../src/features/DateField';
import { useRoomGrid } from '../../../../src/features/queries';
import { api } from '../../../../src/lib/api';
import { errorMessage } from '../../../../src/lib/errors';
import type { Stay } from '../../../../src/lib/types';
import { useAuth } from '../../../../src/state/auth';
import { Button, ErrorBanner, Field, Loading, Screen, Section, T } from '../../../../src/ui';

/** FR-3.5 bed transfer within the same property. */
export default function Transfer() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const stay = useQuery({ queryKey: ['org', orgId, 'stay', id], queryFn: () => api<Stay>(`/stays/${id}`) });
  const grid = useRoomGrid(stay.data?.property.id);
  const groups = useMemo(() => vacantChoices(grid.data), [grid.data]);
  const [bed, setBed] = useState<BedChoice | null>(null);
  const [date, setDate] = useState(todayIST());
  const [rent, setRent] = useState('');

  const save = useMutation({
    mutationFn: () => api(`/stays/${id}/transfer`, { method: 'POST', body: { roomId: bed!.roomId, bedId: bed!.bedId, date, rentPaise: parseRupees(rent) ?? undefined } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['org', orgId] });
      router.back();
    },
  });

  return (
    <Screen edges={['bottom']}>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <Section title={t('stay.newBed')}>
        {grid.isLoading || stay.isLoading ? (
          <Loading />
        ) : (
          <BedPicker
            groups={groups}
            value={bed}
            onChange={(c) => {
              setBed(c);
              setRent(String(c.rentPaise / 100));
            }}
          />
        )}
      </Section>
      {bed ? (
        <>
          <DateField label={t('stay.from')} value={date} onChange={setDate} />
          <Field label={t('stay.newRent')} prefix="₹" keyboardType="number-pad" value={rent} onChangeText={setRent} />
          <T className="mb-5 text-[13px] leading-5 text-ink-muted">{t('stay.transferHint')}</T>
          <Button variant="brand" icon={ArrowLeftRight} title={t('stay.confirmTransfer')} onPress={() => save.mutate()} loading={save.isPending} disabled={!parseRupees(rent)} />
        </>
      ) : null}
    </Screen>
  );
}
