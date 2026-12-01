import { ID_CONSENT_TEXT, ID_TYPES, tenantCreateSchema, type IdType } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ArrowRight, ChevronDown, ChevronUp, IdCard, UserRound } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { tenantKeys } from '../../src/features/queries';
import { api, ApiClientError } from '../../src/lib/api';
import { useDraft } from '../../src/lib/draft';
import { errorMessage, fieldError } from '../../src/lib/errors';
import type { Tenant } from '../../src/lib/types';
import { useAuth } from '../../src/state/auth';
import { Button, Card, Checkbox, Choice, colors, ErrorBanner, Field, IconTile, Screen, T } from '../../src/ui';

interface Draft {
  name: string;
  phone: string;
  altPhone: string;
  occupation: string;
  homeAddress: string;
  emergencyName: string;
  emergencyPhone: string;
  notes: string;
  idType: IdType;
  idNumber: string;
}

const EMPTY: Draft = { name: '', phone: '', altPhone: '', occupation: '', homeAddress: '', emergencyName: '', emergencyPhone: '', notes: '', idType: 'AADHAAR', idNumber: '' };

/** FR-3.1 / FR-3.2: add tenant with optional ID and consent. */
export default function NewTenant() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const [draft, setDraft, clearDraft] = useDraft<Draft>('tenant-new', EMPTY);
  const [consent, setConsent] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [existing, setExisting] = useState<{ tenantId: string; name: string } | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const tr = (c?: string) => fieldError(t, c);

  const save = useMutation({
    mutationFn: (body: object) => api<Tenant>('/tenants', { method: 'POST', body }),
    onError: (e) => {
      if (e instanceof ApiClientError && e.code === 'TENANT_EXISTS') setExisting(e.details as { tenantId: string; name: string });
    },
  });

  const submit = async (thenCheckIn: boolean) => {
    setExisting(null);
    const hasId = draft.idNumber.trim().length > 0;
    const parsed = tenantCreateSchema.safeParse({
      name: draft.name,
      phone: draft.phone,
      altPhone: draft.altPhone,
      occupation: draft.occupation,
      homeAddress: draft.homeAddress,
      emergencyName: draft.emergencyName,
      emergencyPhone: draft.emergencyPhone,
      notes: draft.notes,
      id: hasId ? { type: draft.idType, number: draft.idNumber, consent } : undefined,
    });
    if (!parsed.success) {
      const e: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.');
        e[key === 'name' ? 'name' : key] = issue.message.startsWith('String must') ? 'REQUIRED' : issue.message;
      }
      setErrors(e);
      return;
    }
    setErrors({});
    const tenant = await save.mutateAsync(parsed.data).catch(() => null);
    if (!tenant) return;
    clearDraft();
    await qc.invalidateQueries({ queryKey: tenantKeys.all(orgId) });
    if (thenCheckIn) router.replace({ pathname: '/check-in', params: { tenantId: tenant.id } });
    else router.replace({ pathname: '/tenant/[id]', params: { id: tenant.id } });
  };

  return (
    <Screen edges={['bottom']}>
      {existing ? (
        <Card className="mb-4 border-notice/30 bg-notice-bg">
          <T w="medium" className="mb-2 text-sm text-ink">
            {t('tenant.exists', { name: existing.name })}
          </T>
          <Button size="md" variant="secondary" title={t('tenant.useExisting')} onPress={() => router.replace({ pathname: '/tenant/[id]', params: { id: existing.tenantId } })} />
        </Card>
      ) : save.error ? (
        <ErrorBanner message={errorMessage(t, save.error)} />
      ) : null}

      <Card className="mb-4">
        <View className="mb-4 flex-row items-center">
          <IconTile icon={UserRound} tone="info" size={36} />
          <T w="semibold" className="ml-3 text-[16px]">
            {t('tenant.newTitle')}
          </T>
        </View>
        <Field label={t('tenant.name')} value={draft.name} onChangeText={(v) => set('name', v)} autoComplete="name" placeholder="Ravi Kumar" error={tr(errors.name)} />
        <Field label={t('tenant.phone')} prefix="+91" keyboardType="phone-pad" value={draft.phone} onChangeText={(v) => set('phone', v)} placeholder="98765 43210" error={tr(errors.phone)} />
        {/* Parents get receipts and reminders on WhatsApp (hostels where parents pay), so these stay visible. */}
        <Field label={t('tenant.emergencyName')} value={draft.emergencyName} onChangeText={(v) => set('emergencyName', v)} />
        <Field label={t('tenant.emergencyPhone')} prefix="+91" keyboardType="phone-pad" value={draft.emergencyPhone} onChangeText={(v) => set('emergencyPhone', v)} error={tr(errors.emergencyPhone)} />
        <Pressable onPress={() => setShowMore((s) => !s)} className="min-h-11 flex-row items-center">
          <T w="semibold" className="text-sm text-brand">
            {t('tenant.more')}
          </T>
          {showMore ? <ChevronUp size={16} color={colors.brand.DEFAULT} /> : <ChevronDown size={16} color={colors.brand.DEFAULT} />}
        </Pressable>
        {showMore ? (
          <View className="mt-2">
            <Field label={t('tenant.altPhone')} prefix="+91" keyboardType="phone-pad" value={draft.altPhone} onChangeText={(v) => set('altPhone', v)} error={tr(errors.altPhone)} />
            <Field label={t('tenant.occupation')} value={draft.occupation} onChangeText={(v) => set('occupation', v)} placeholder="Software engineer" />
            <Field label={t('tenant.homeAddress')} value={draft.homeAddress} onChangeText={(v) => set('homeAddress', v)} />
            <Field label={t('tenant.notes')} value={draft.notes} onChangeText={(v) => set('notes', v)} multiline />
          </View>
        ) : null}
      </Card>

      <Card className="mb-5">
        <View className="mb-4 flex-row items-center">
          <IconTile icon={IdCard} tone="brand" size={36} />
          <T w="semibold" className="ml-3 text-[16px]">
            {t('tenant.idSection')}
          </T>
        </View>
        <Choice variant="chips" label={t('tenant.idType')} options={ID_TYPES.map((v) => ({ value: v, label: t(`tenant.idTypes.${v}`) }))} value={draft.idType} onChange={(v) => set('idType', v)} />
        <Field
          label={t('tenant.idNumber')}
          value={draft.idNumber}
          onChangeText={(v) => set('idNumber', v)}
          autoCapitalize="characters"
          placeholder={draft.idType === 'AADHAAR' ? '1234 5678 9012' : draft.idType === 'PAN' ? 'ABCDE1234F' : ''}
          error={tr(errors['id.number'])}
        />
        {draft.idNumber.trim() ? <Checkbox checked={consent} onChange={setConsent} label={ID_CONSENT_TEXT} error={tr(errors['id.consent'])} /> : null}
      </Card>

      <Button variant="brand" icon={ArrowRight} title={t('tenant.saveAndCheckIn')} onPress={() => void submit(true)} loading={save.isPending} />
      <Button variant="ghost" title={t('tenant.saveOnly')} onPress={() => void submit(false)} disabled={save.isPending} />
    </Screen>
  );
}
