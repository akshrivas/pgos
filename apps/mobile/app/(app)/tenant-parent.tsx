import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, Users } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { tenantKeys, useTenant } from '../../src/features/queries';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { Button, Card, ErrorBanner, Field, IconTile, Loading, Screen, T } from '../../src/ui';

/** Parent or guardian contact: receipts and reminders can go to this number on WhatsApp. */
export default function TenantParent() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const { id } = useLocalSearchParams<{ id: string }>();
  const profile = useTenant(id);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const tenant = profile.data?.tenant;
  useEffect(() => {
    if (!tenant) return;
    setName(tenant.emergencyName ?? '');
    setPhone((tenant.emergencyPhone ?? '').replace(/^\+91/, ''));
  }, [tenant]);

  const save = useMutation({
    mutationFn: () => api(`/tenants/${id}`, { method: 'PATCH', body: { emergencyName: name.trim(), emergencyPhone: phone.trim() } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: tenantKeys.all(orgId) });
      await qc.invalidateQueries({ queryKey: ['org', orgId, 'dues'] });
      router.back();
    },
  });

  if (!tenant) return <Screen edges={['bottom']}>{profile.error ? <ErrorBanner message={errorMessage(t, profile.error)} /> : <Loading />}</Screen>;
  return (
    <Screen edges={['bottom']}>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <Card className="mb-5">
        <View className="mb-4 flex-row items-center">
          <IconTile icon={Users} tone="notice" size={36} />
          <View className="ml-3 flex-1">
            <T w="semibold" className="text-[16px]">
              {tenant.name}
            </T>
            <T className="text-[13px] text-ink-muted">{t('tenant.parentHint')}</T>
          </View>
        </View>
        <Field label={t('tenant.emergencyName')} value={name} onChangeText={setName} />
        <Field label={t('tenant.emergencyPhone')} prefix="+91" keyboardType="phone-pad" value={phone} onChangeText={setPhone} placeholder="98765 43210" />
      </Card>
      <Button variant="brand" icon={Check} title={t('common.save')} onPress={() => save.mutate()} loading={save.isPending} />
    </Screen>
  );
}
