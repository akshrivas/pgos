import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Undo2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { Button, Card, ErrorBanner, Field, Screen, T } from '../../src/ui';

/** FR-5.7 / §6.6 Owner reverses a payment with a reason. */
export default function ReversePayment() {
  const { t } = useTranslation();
  const { id, label } = useLocalSearchParams<{ id: string; label?: string }>();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const [reason, setReason] = useState('');
  const save = useMutation({
    mutationFn: () => api(`/payments/${id}/reverse`, { method: 'POST', body: { reason: reason.trim() } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['org', orgId] });
      router.back();
    },
  });
  return (
    <Screen edges={['bottom']}>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <Card className="mb-5">
        {label ? (
          <T w="semibold" className="mb-2 text-[16px]">
            {label}
          </T>
        ) : null}
        <T className="mb-4 text-[13px] leading-5 text-ink-muted">{t('reverse.hint')}</T>
        <Field label={t('reverse.reason')} value={reason} onChangeText={setReason} placeholder={t('reverse.reasonPlaceholder')} />
      </Card>
      <Button variant="danger" icon={Undo2} title={t('reverse.confirm')} onPress={() => save.mutate()} loading={save.isPending} disabled={reason.trim().length < 3} />
    </Screen>
  );
}
