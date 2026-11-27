import { GENDER_TYPES, upiIdSchema, type GenderType, type Language, type RoomBulkCreateInput } from '@pgos/shared';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, Check, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { emptyRange, RoomRangeForm, toBulkInput, type RoomRangeDraft } from '../../src/features/RoomRangeForm';
import { HINDI_ENABLED, setLanguage } from '../../src/i18n';
import { api } from '../../src/lib/api';
import { useDraft } from '../../src/lib/draft';
import { errorMessage, fieldError } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { Button, Card, Choice, colors, ErrorBanner, Field, IconButton, Screen, T } from '../../src/ui';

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

function Steps({ step }: { step: number }) {
  return (
    <View className="mb-8 flex-row gap-2">
      {[1, 2, 3].map((s) => (
        <View key={s} className={`h-1.5 flex-1 rounded-full ${s <= step ? 'bg-brand' : 'bg-line'}`} />
      ))}
    </View>
  );
}

function Heading({ step, title, hint }: { step: number; title: string; hint: string }) {
  const { t } = useTranslation();
  return (
    <View className="mb-6">
      <T w="semibold" className="mb-2 text-xs uppercase text-brand" style={{ letterSpacing: 1 }}>
        {t('onboarding.stepOf', { step, total: 3 })}
      </T>
      <T w="bold" className="text-[28px] leading-9" style={{ letterSpacing: -0.6 }}>
        {title}
      </T>
      <T className="mt-1.5 text-[15px] leading-6 text-ink-muted">{hint}</T>
    </View>
  );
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
          language: HINDI_ENABLED ? draft.language : 'en',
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

  const back = draft.step > 1 ? () => set('step', (draft.step - 1) as 1 | 2) : null;

  return (
    <Screen edges={['top', 'bottom']}>
      <View className="mb-6 mt-2 h-11">{back ? <IconButton icon={ArrowLeft} label={t('common.back')} onPress={back} /> : null}</View>
      <Steps step={draft.step} />

      {draft.step === 1 ? (
        <>
          <Heading step={1} title={t('onboarding.aboutYou')} hint={t('onboarding.aboutYouHint')} />
          <Field label={t('onboarding.yourName')} value={draft.name} onChangeText={(v) => set('name', v)} autoComplete="name" placeholder="Asha Sharma" error={tr(errors.name)} onSubmitEditing={next1} />
          {HINDI_ENABLED ? (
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
          ) : null}
          <View className="mt-2">
            <Button title={t('common.continue')} onPress={next1} />
          </View>
        </>
      ) : null}

      {draft.step === 2 ? (
        <>
          <Heading step={2} title={t('onboarding.business')} hint={t('onboarding.businessHint')} />
          <Field label={t('onboarding.orgName')} placeholder={t('onboarding.orgNameHint')} value={draft.orgName} onChangeText={(v) => set('orgName', v)} error={tr(errors.orgName)} />
          <Field label={t('onboarding.propertyName')} placeholder="Sai Shree PG" value={draft.propertyName} onChangeText={(v) => set('propertyName', v)} error={tr(errors.propertyName)} />
          <Choice
            label={t('onboarding.genderType')}
            options={GENDER_TYPES.map((g) => ({ value: g, label: t(`gender.${g}`) }))}
            value={draft.genderType}
            onChange={(v) => set('genderType', v)}
          />
          <Field label={t('onboarding.address')} value={draft.address} onChangeText={(v) => set('address', v)} placeholder="12, MG Road" />
          <Field label={t('onboarding.city')} value={draft.city} onChangeText={(v) => set('city', v)} placeholder="Pune" />
          <Field
            label={t('onboarding.upiId')}
            hint={t('onboarding.upiHint')}
            autoCapitalize="none"
            value={draft.upiId}
            onChangeText={(v) => set('upiId', v)}
            placeholder="name@okaxis"
            error={tr(errors.upiId)}
          />
          <View className="mt-2">
            <Button title={t('common.continue')} onPress={next2} />
          </View>
        </>
      ) : null}

      {draft.step === 3 ? (
        <>
          <Heading step={3} title={t('onboarding.roomsTitle')} hint={t('onboarding.roomsHint')} />
          {submit.error ? <ErrorBanner message={errorMessage(t, submit.error)} /> : null}
          {draft.ranges.map((range, i) => (
            <Card key={i} className="mb-3">
              {draft.ranges.length > 1 ? (
                <Pressable
                  accessibilityLabel={t('common.remove')}
                  onPress={() => set('ranges', draft.ranges.filter((_, j) => j !== i))}
                  className="absolute right-3 top-3 z-10 h-9 w-9 items-center justify-center rounded-full bg-blocked-bg"
                >
                  <Trash2 size={16} color={colors.blocked.DEFAULT} />
                </Pressable>
              ) : null}
              <RoomRangeForm
                value={range}
                errors={rangeErrors[i]}
                translateError={tr}
                onChange={(r) => set('ranges', draft.ranges.map((x, j) => (j === i ? r : x)))}
              />
            </Card>
          ))}
          <Button variant="secondary" icon={Plus} title={t('onboarding.addRange')} onPress={() => set('ranges', [...draft.ranges, emptyRange()])} />
          <View className="mt-6">
            <Button variant="brand" icon={Check} title={t('onboarding.finish')} onPress={() => finish(true)} loading={submit.isPending} />
            <Button variant="ghost" title={t('onboarding.skipRooms')} onPress={() => finish(false)} disabled={submit.isPending} />
          </View>
        </>
      ) : null}
    </Screen>
  );
}
