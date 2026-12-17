import { nextRoomNumber } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PropertySwitcher } from '../../src/features/PropertySwitcher';
import { keys, useRoomGrid, useSelectedProperty } from '../../src/features/queries';
import { emptyGroup, planGroups, RoomSetup, type RoomGroupDraft } from '../../src/features/RoomSetup';
import { api } from '../../src/lib/api';
import { useDraft } from '../../src/lib/draft';
import { errorMessage } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { Button, ErrorBanner, Loading, Screen, T } from '../../src/ui';

/** FR-2.2 add rooms: how many, beds in each, rent. Numbers continue after the last room. */
export default function AddRooms() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const { property, properties } = useSelectedProperty(false);
  const grid = useRoomGrid(property?.id);
  const [stored, setGroups, clearDraft] = useDraft<RoomGroupDraft[]>('add-room-groups', [emptyGroup()]);
  const groups = Array.isArray(stored) && stored.length ? stored : [emptyGroup()];
  const [showErrors, setShowErrors] = useState(false);
  const firstNumber = nextRoomNumber((grid.data?.rooms ?? []).map((r) => r.number));

  const save = useMutation({
    mutationFn: (body: object) => api<{ created: number }>(`/properties/${property!.id}/rooms/groups`, { method: 'POST', body }),
    onSuccess: async () => {
      clearDraft();
      await qc.invalidateQueries({ queryKey: keys.grid(orgId, property!.id) });
      router.back();
    },
  });

  const submit = () => {
    const plan = planGroups(groups, firstNumber);
    setShowErrors(true);
    if (plan.inputs && property) save.mutate({ groups: plan.inputs });
  };

  return (
    <Screen edges={['bottom']}>
      <T className="mb-4 text-[15px] leading-6 text-ink-muted">{t('setup.hint')}</T>
      <PropertySwitcher properties={properties} selectedId={property?.id ?? null} allowAll={false} />
      {grid.isLoading ? (
        <Loading />
      ) : (
        <>
          <RoomSetup groups={groups} onChange={setGroups} firstNumber={firstNumber} showErrors={showErrors} />
          {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
          <Button variant="brand" icon={Check} title={t('rooms.addRooms')} onPress={submit} loading={save.isPending} disabled={!property} />
        </>
      )}
    </Screen>
  );
}
