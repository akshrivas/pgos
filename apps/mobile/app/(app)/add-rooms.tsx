import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PropertySwitcher } from '../../src/features/PropertySwitcher';
import { keys, useSelectedProperty } from '../../src/features/queries';
import { emptyRange, RoomRangeForm, toBulkInput, type RoomRangeDraft } from '../../src/features/RoomRangeForm';
import { api } from '../../src/lib/api';
import { useDraft } from '../../src/lib/draft';
import { errorMessage, fieldError } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { Button, Card, ErrorBanner, Screen, T } from '../../src/ui';

/** FR-2.2 bulk add rooms. */
export default function AddRooms() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const { property, properties } = useSelectedProperty(false);
  const [draft, setDraft, clearDraft] = useDraft<RoomRangeDraft>('add-rooms', emptyRange());
  const [errors, setErrors] = useState<Partial<Record<keyof RoomRangeDraft, string>>>({});

  const save = useMutation({
    mutationFn: (body: object) => api<{ created: number }>(`/properties/${property!.id}/rooms/bulk`, { method: 'POST', body }),
    onSuccess: async () => {
      clearDraft();
      await qc.invalidateQueries({ queryKey: keys.grid(orgId, property!.id) });
      router.back();
    },
  });

  const submit = () => {
    const { value, errors: e } = toBulkInput(draft);
    setErrors(e);
    if (value && property) save.mutate(value);
  };

  return (
    <Screen edges={['bottom']}>
      <T className="mb-4 text-[15px] leading-6 text-ink-muted">{t('onboarding.roomsHint')}</T>
      <PropertySwitcher properties={properties} selectedId={property?.id ?? null} allowAll={false} />
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <Card className="mb-4">
        <RoomRangeForm value={draft} onChange={setDraft} errors={errors} translateError={(c) => fieldError(t, c)} />
      </Card>
      <Button variant="brand" icon={Check} title={t('rooms.addRooms')} onPress={submit} loading={save.isPending} disabled={!property} />
    </Screen>
  );
}
