import { GENDER_TYPES, upiIdSchema, type GenderType, type Language, type RoomBulkCreateInput } from '@pgos/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { emptyRange, RoomRangeForm, toBulkInput, type RoomRangeDraft } from '../../src/features/RoomRangeForm';
import { setLanguage } from '../../src/i18n';
import { api } from '../../src/lib/api';
import { useDraft } from '../../src/lib/draft';
import { errorMessage, fieldError } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { Button, Card, Choice, ErrorBanner, Field, Muted, Screen, Title } from '../../src/ui';

interface Draft {
  step: 1 | 2 | 3;
  name: string;
  language: Language;
  orgName: string;
  propertyName: string;
  address: string;
  city: string;
  genderType: GenderType;
  upiId: string;
  ranges: RoomRangeDraft[];
}

/** FR-1.2 / FR-1.3 setup wizard: about you → your PG → rooms. Reaches Today in minutes. */
export default function Onboarding() {
  const { t, i18n } = useTranslation();
  const completeOnboarding = useAuth((s) => s.completeOnboarding);
  const [draft, setDraft, clearDraft] = useDraft<Draft>('onboarding', {
    step: 1,
    name: '',
    language: i18n.language === 'hi' ? 'hi' : 'en',
    orgName: '',
    propertyName: '',
    address: '',
    city: '',
    genderType: 'BOYS',
    upiId: '',
    ranges: [emptyRange()],
  });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [rangeErrors, setRangeErrors] = useState<Partial<Record<keyof RoomRangeDraft, string>>[]>([]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const tr = (code: string | undefined) => fieldError(t, code);

  const submit = useMutation({
    mutationFn: (rooms: RoomBulkCreateInput[]) =>
      api<{ accessToken: string; currentOrgId: string }>('/onboarding', {
        method: 'POST',
        body: {
          name: draft.name.trim(),
          language: draft.language,
          orgName: draft.orgName.trim(),
          property: {
            name: draft.propertyName.trim(),
            address: draft.address.trim(),
            city: draft.city.trim(),
            genderType: draft.genderType,
            upiId: draft.upiId.trim() || undefined,
          },
          rooms,
        },
      }),
    onSuccess: async (res) => {
      clearDraft();
      await completeOnboarding(res.accessToken, res.currentOrgId);
    },
  });

  const next1 = () => {
    if (!draft.name.trim()) return setErrors({ name: 'REQUIRED' });
    setErrors({});
    set('step', 2);
  };

  const next2 = () => {
    const e: Record<string, string> = {};
    if (draft.orgName.trim().length < 2) e.orgName = 'REQUIRED';
    if (draft.propertyName.trim().length < 2) e.propertyName = 'REQUIRED';
    if (draft.upiId.trim() && !upiIdSchema.safeParse(draft.upiId).success) e.upiId = 'UPI_INVALID';
    setErrors(e);
    if (Object.keys(e).length === 0) set('step', 3);
  };

  const finish = (withRooms: boolean) => {
    if (!withRooms) return submit.mutate([]);
    const results = draft.ranges.map(toBulkInput);
    setRangeErrors(results.map((r) => r.errors));
    if (results.every((r) => r.value)) submit.mutate(results.map((r) => r.value!));
  };

  return (
    <Screen>
      <Muted>{t('onboarding.stepOf', { step: draft.step, total: 3 })}</Muted>
      {draft.step === 1 ? (
        <>
          <Title>{t('onboarding.aboutYou')}</Title>
          <Field label={t('onboarding.yourName')} value={draft.name} onChangeText={(v) => set('name', v)} autoComplete="name" error={tr(errors.name)} />
          <Choice
            label={t('onboarding.language')}
            options={[
              { value: 'hi' as const, label: 'हिंदी' },
              { value: 'en' as const, label: 'English' },
            ]}
            value={draft.language}
            onChange={(lang) => {
              set('language', lang);
              setLanguage(lang);
            }}
          />
          <Button title={t('common.continue')} onPress={next1} />
        </>
      ) : null}

      {draft.step === 2 ? (
        <>
          <Title>{t('onboarding.business')}</Title>
          <Field label={t('onboarding.orgName')} placeholder={t('onboarding.orgNameHint')} value={draft.orgName} onChangeText={(v) => set('orgName', v)} error={tr(errors.orgName)} />
          <Field label={t('onboarding.propertyName')} value={draft.propertyName} onChangeText={(v) => set('propertyName', v)} error={tr(errors.propertyName)} />
          <Field label={t('onboarding.address')} value={draft.address} onChangeText={(v) => set('address', v)} />
          <Field label={t('onboarding.city')} value={draft.city} onChangeText={(v) => set('city', v)} />
          <Choice
            label={t('onboarding.genderType')}
            options={GENDER_TYPES.map((g) => ({ value: g, label: t(`gender.${g}`) }))}
            value={draft.genderType}
            onChange={(v) => set('genderType', v)}
          />
          <Field
            label={t('onboarding.upiId')}
            hint={t('onboarding.upiHint')}
            autoCapitalize="none"
            value={draft.upiId}
            onChangeText={(v) => set('upiId', v)}
            placeholder="name@okaxis"
            error={tr(errors.upiId)}
          />
          <Button title={t('common.continue')} onPress={next2} />
          <Button variant="ghost" title={t('common.back')} onPress={() => set('step', 1)} />
        </>
      ) : null}

      {draft.step === 3 ? (
        <>
          <Title>{t('onboarding.rooms')}</Title>
          <Text className="mb-3 text-sm text-ink-muted">{t('onboarding.roomsHint')}</Text>
          {submit.error ? <ErrorBanner message={errorMessage(t, submit.error)} /> : null}
          {draft.ranges.map((range, i) => (
            <Card key={i}>
              <RoomRangeForm
                value={range}
                errors={rangeErrors[i]}
                translateError={tr}
                onChange={(r) => set('ranges', draft.ranges.map((x, j) => (j === i ? r : x)))}
              />
              {draft.ranges.length > 1 ? (
                <Button variant="danger" title={t('common.remove')} onPress={() => set('ranges', draft.ranges.filter((_, j) => j !== i))} />
              ) : null}
            </Card>
          ))}
          <Button variant="secondary" icon="add" title={t('onboarding.addRange')} onPress={() => set('ranges', [...draft.ranges, emptyRange()])} />
          <View className="mt-4">
            <Button title={t('onboarding.finish')} onPress={() => finish(true)} loading={submit.isPending} />
            <Button variant="ghost" title={t('onboarding.skipRooms')} onPress={() => finish(false)} disabled={submit.isPending} />
            <Button variant="ghost" title={t('common.back')} onPress={() => set('step', 2)} />
          </View>
        </>
      ) : null}
    </Screen>
  );
}
