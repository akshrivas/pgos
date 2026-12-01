import { GENDER_TYPES, suggestReceiptPrefix, upiIdSchema, type GenderType } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Check, Power, SlidersHorizontal } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useProperties } from '../../src/features/queries';
import { api } from '../../src/lib/api';
import { errorMessage, fieldError } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { useUi } from '../../src/state/ui';
import { Button, Card, Choice, ErrorBanner, Field, Screen, T } from '../../src/ui';

/** FR-2.1 create, edit and deactivate a property. */
export default function PropertyEdit() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const setPropertyId = useUi((s) => s.setPropertyId);
  const existing = useProperties().data?.find((p) => p.id === id);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [genderType, setGenderType] = useState<GenderType>('BOYS');
  const [upiId, setUpiId] = useState('');
  const [prefix, setPrefix] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!existing) return;
    setName(existing.name);
    setAddress(existing.address);
    setCity(existing.city);
    setGenderType(existing.genderType);
    setUpiId(existing.upiId ?? '');
    setPrefix(existing.receiptPrefix);
  }, [existing]);

  const refresh = () => qc.invalidateQueries({ queryKey: ['org', orgId] });
  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), address: address.trim(), city: city.trim(), genderType, upiId: upiId.trim() || undefined, receiptPrefix: (prefix.trim() || suggestReceiptPrefix(name)).toUpperCase() };
      return id ? api(`/properties/${id}`, { method: 'PATCH', body }) : api<{ id: string }>('/properties', { method: 'POST', body });
    },
    onSuccess: async (res) => {
      await refresh();
      if (!id && res && typeof res === 'object' && 'id' in res) setPropertyId((res as { id: string }).id);
      router.back();
    },
  });
  const toggle = useMutation({
    mutationFn: () => api(`/properties/${id}`, { method: 'PATCH', body: { status: existing?.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' } }),
    onSuccess: refresh,
  });

  const submit = () => {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'REQUIRED';
    if (upiId.trim() && !upiIdSchema.safeParse(upiId).success) e.upiId = 'UPI_INVALID';
    if (prefix.trim() && !/^[A-Za-z0-9]{1,5}$/.test(prefix.trim())) e.prefix = 'VALIDATION_FAILED';
    setErrors(e);
    if (!Object.keys(e).length) save.mutate();
  };

  const shownPrefix = (prefix.trim() || suggestReceiptPrefix(name || 'PG')).toUpperCase();
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: id ? t('property.edit') : t('property.newTitle') }} />
      {save.error || toggle.error ? <ErrorBanner message={errorMessage(t, save.error ?? toggle.error)} /> : null}
      <Card className="mb-5">
        <Field label={t('onboarding.propertyName')} value={name} onChangeText={setName} error={fieldError(t, errors.name)} />
        <Choice label={t('onboarding.genderType')} options={GENDER_TYPES.map((g) => ({ value: g, label: t(`gender.${g}`) }))} value={genderType} onChange={setGenderType} />
        <Field label={t('onboarding.address')} value={address} onChangeText={setAddress} />
        <Field label={t('onboarding.city')} value={city} onChangeText={setCity} />
        <Field label={t('onboarding.upiId')} autoCapitalize="none" value={upiId} onChangeText={setUpiId} placeholder="name@okaxis" error={fieldError(t, errors.upiId)} />
        <Field
          label={t('property.receiptPrefix')}
          autoCapitalize="characters"
          maxLength={5}
          value={prefix}
          onChangeText={setPrefix}
          placeholder={suggestReceiptPrefix(name || 'PG')}
          hint={t('property.receiptPrefixHint', { example: `${shownPrefix}-000001` })}
          error={fieldError(t, errors.prefix)}
        />
      </Card>
      <Button variant="brand" icon={Check} title={t('property.save')} onPress={submit} loading={save.isPending} />
      {id ? (
        <>
          <Button variant="secondary" icon={SlidersHorizontal} title={t('property.rentSettings')} onPress={() => router.push({ pathname: '/rent-settings', params: { id } })} />
          <Button variant="danger" icon={Power} title={existing?.status === 'ACTIVE' ? t('property.deactivate') : t('property.activate')} onPress={() => toggle.mutate()} loading={toggle.isPending} />
          {existing?.status === 'ACTIVE' ? <T className="mt-1 text-center text-xs text-ink-muted">{t('property.deactivateHint')}</T> : null}
        </>
      ) : null}
    </Screen>
  );
}
