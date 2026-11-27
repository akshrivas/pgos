import { parseRupees, todayIST } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DateField } from '../../src/features/DateField';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useAuth, useIsOwner } from '../../src/state/auth';
import { Button, Card, Choice, ErrorBanner, Field, Screen } from '../../src/ui';

/** FR-4.4 one-off charge (electricity, extra) or discount (Owner only). */
export default function AddCharge() {
  const { t } = useTranslation();
  const { stayId } = useLocalSearchParams<{ stayId: string }>();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const isOwner = useIsOwner();
  const kinds = (isOwner ? ['ELECTRICITY', 'EXTRA', 'DISCOUNT'] : ['ELECTRICITY', 'EXTRA']) as ('ELECTRICITY' | 'EXTRA' | 'DISCOUNT')[];
  const [kind, setKind] = useState<(typeof kinds)[number]>('ELECTRICITY');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayIST());
  const amountPaise = parseRupees(amount);

  const save = useMutation({
    mutationFn: () => api(`/stays/${stayId}/charges`, { method: 'POST', body: { kind, amountPaise, dueDate: date, note: note.trim() } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['org', orgId] });
      router.back();
    },
  });

  return (
    <Screen edges={['bottom']}>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <Card className="mb-5">
        <Choice label={t('charge.kind')} options={kinds.map((k) => ({ value: k, label: t(`charge.kinds.${k}`) }))} value={kind} onChange={setKind} />
        <Field label={t('charge.amount')} prefix="₹" keyboardType="number-pad" value={amount} onChangeText={setAmount} />
        <Field label={t('charge.note')} value={note} onChangeText={setNote} placeholder={t('charge.notePlaceholder')} />
        <DateField label={t('charge.date')} value={date} onChange={setDate} />
      </Card>
      <Button variant="brand" icon={Plus} title={t('charge.save')} onPress={() => save.mutate()} loading={save.isPending} disabled={!amountPaise || amountPaise <= 0 || note.trim().length < 2} />
    </Screen>
  );
}
