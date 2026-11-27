import { zodResolver } from '@hookform/resolvers/zod';
import { formatINR, parseRupees, phoneSchema } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, Text, View } from 'react-native';
import { z } from 'zod';
import { keys, useInvites, useMembers, useProperties } from '../../src/features/queries';
import { api } from '../../src/lib/api';
import { errorMessage, fieldError } from '../../src/lib/errors';
import type { Invite } from '../../src/lib/types';
import { useAuth } from '../../src/state/auth';
import { Button, Card, ErrorBanner, Field, Muted, Row, Screen, Subtitle } from '../../src/ui';

const formSchema = z.object({ phone: phoneSchema, expenseLimit: z.string() });

/** FR-1.4 invite a manager; FR-1.5 sign out their devices. Owner only. */
export default function Team() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const properties = useProperties();
  const members = useMembers(true);
  const invites = useInvites(true);
  const [propertyIds, setPropertyIds] = useState<string[]>([]);
  const [sent, setSent] = useState<Invite | null>(null);
  const form = useForm<{ phone: string; expenseLimit: string }>({ resolver: zodResolver(formSchema), defaultValues: { phone: '', expenseLimit: '' } });

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: keys.members(orgId) }), qc.invalidateQueries({ queryKey: keys.invites(orgId) })]);

  const invite = useMutation({
    mutationFn: (body: object) => api<Invite>('/org/invites', { method: 'POST', body }),
    onSuccess: async (inv) => {
      setSent(inv);
      form.reset();
      setPropertyIds([]);
      await refresh();
    },
  });
  const revoke = useMutation({ mutationFn: (id: string) => api(`/org/invites/${id}`, { method: 'DELETE' }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: string) => api(`/org/members/${id}`, { method: 'DELETE' }), onSuccess: refresh });
  const signOut = useMutation({ mutationFn: (id: string) => api(`/org/members/${id}/sign-out`, { method: 'POST' }) });

  const onSubmit = form.handleSubmit(({ phone, expenseLimit }) => {
    const limit = expenseLimit.trim() ? parseRupees(expenseLimit) : null;
    if (expenseLimit.trim() && (limit === null || limit < 0)) return form.setError('expenseLimit', { message: 'AMOUNT_INVALID' });
    invite.mutate({ phone, role: 'MANAGER', propertyIds, expenseLimitPaise: limit });
  });

  const error = invite.error ?? revoke.error ?? remove.error ?? signOut.error;
  const managers = (members.data ?? []).filter((m) => !m.isYou);

  return (
    <Screen>
      {error ? <ErrorBanner message={errorMessage(t, error)} /> : null}
      <Subtitle>{t('team.invite')}</Subtitle>
      <Card>
        <Controller
          control={form.control}
          name="phone"
          render={({ field, fieldState }) => (
            <Field label={t('team.phone')} keyboardType="phone-pad" value={field.value} onChangeText={field.onChange} error={fieldError(t, fieldState.error?.message)} />
          )}
        />
        <Text className="mb-1 text-sm font-medium text-ink">{t('team.properties')}</Text>
        <View className="mb-3 flex-row flex-wrap gap-2">
          {(properties.data ?? []).map((p) => {
            const on = propertyIds.includes(p.id);
            return (
              <Pressable
                key={p.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => setPropertyIds(on ? propertyIds.filter((x) => x !== p.id) : [...propertyIds, p.id])}
                className={`min-h-11 justify-center rounded-xl border px-4 ${on ? 'border-brand bg-brand-light' : 'border-surface-line bg-surface'}`}
              >
                <Text className={on ? 'font-semibold text-brand-dark' : 'text-ink'}>{p.name}</Text>
              </Pressable>
            );
          })}
        </View>
        <Controller
          control={form.control}
          name="expenseLimit"
          render={({ field, fieldState }) => (
            <Field label={t('team.expenseLimit')} keyboardType="number-pad" value={field.value} onChangeText={field.onChange} error={fieldError(t, fieldState.error?.message)} />
          )}
        />
        <Button title={t('team.sendInvite')} onPress={onSubmit} loading={invite.isPending} />
        {sent?.whatsappUrl ? (
          <Button variant="secondary" icon="logo-whatsapp" title={t('team.shareOnWhatsApp')} onPress={() => Linking.openURL(sent.whatsappUrl!)} />
        ) : null}
      </Card>

      <Subtitle>{t('team.members')}</Subtitle>
      {managers.length === 0 ? <Muted>{t('team.empty')}</Muted> : null}
      {managers.map((m) => (
        <Card key={m.id}>
          <Text className="text-base font-semibold text-ink">{m.name ?? m.phone}</Text>
          <Muted>
            {m.phone} · {t(`more.role.${m.role}`)}
            {m.expenseLimitPaise != null ? ` · ${formatINR(m.expenseLimitPaise)}` : ''}
          </Muted>
          <Button variant="secondary" title={t('team.signOutDevices')} onPress={() => signOut.mutate(m.id)} loading={signOut.isPending} />
          <Button variant="danger" title={t('team.removeMember')} onPress={() => remove.mutate(m.id)} loading={remove.isPending} />
        </Card>
      ))}

      <Subtitle>{t('team.invites')}</Subtitle>
      {(invites.data ?? []).map((inv) => (
        <Row
          key={inv.id}
          title={inv.phone}
          subtitle={t(`team.inviteStatus.${inv.status}`)}
          right={inv.status === 'PENDING' ? <Button variant="ghost" title={t('team.revoke')} onPress={() => revoke.mutate(inv.id)} /> : null}
        />
      ))}
    </Screen>
  );
}
