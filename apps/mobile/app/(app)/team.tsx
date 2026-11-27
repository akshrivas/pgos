import { zodResolver } from '@hookform/resolvers/zod';
import { formatINR, parseRupees, phoneSchema } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, LogOut, MessageCircle, Send, Trash2, UserRoundPlus, X } from 'lucide-react-native';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, View } from 'react-native';
import { z } from 'zod';
import { keys, useInvites, useMembers, useProperties } from '../../src/features/queries';
import { api } from '../../src/lib/api';
import { errorMessage, fieldError } from '../../src/lib/errors';
import type { Invite } from '../../src/lib/types';
import { useAuth } from '../../src/state/auth';
import { Avatar, Button, Card, colors, ErrorBanner, Field, IconTile, ListGroup, ListItem, Pill, Screen, Section, T, tap } from '../../src/ui';

const formSchema = z.object({ phone: phoneSchema, expenseLimit: z.string() });

const STATUS_TONE = { PENDING: 'notice', ACCEPTED: 'occupied', REVOKED: 'vacant', EXPIRED: 'vacant' } as const;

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
  const pendingInvites = (invites.data ?? []).filter((i) => i.status !== 'ACCEPTED');

  return (
    <Screen edges={['bottom']}>
      {error ? <ErrorBanner message={errorMessage(t, error)} /> : null}

      <Card className="mb-6">
        <View className="mb-4 flex-row items-center">
          <IconTile icon={UserRoundPlus} tone="brand" />
          <T w="semibold" className="ml-3 text-[17px]">
            {t('team.invite')}
          </T>
        </View>
        <Controller
          control={form.control}
          name="phone"
          render={({ field, fieldState }) => (
            <Field
              label={t('team.phone')}
              prefix="+91"
              keyboardType="phone-pad"
              placeholder="98765 43210"
              value={field.value}
              onChangeText={field.onChange}
              error={fieldError(t, fieldState.error?.message)}
            />
          )}
        />
        <T w="medium" className="mb-1.5 text-[13px] text-ink-soft">
          {t('team.properties')}
        </T>
        <View className="mb-4 flex-row flex-wrap gap-2">
          {(properties.data ?? []).map((p) => {
            const on = propertyIds.includes(p.id);
            return (
              <Pressable
                key={p.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                onPress={() => {
                  tap();
                  setPropertyIds(on ? propertyIds.filter((x) => x !== p.id) : [...propertyIds, p.id]);
                }}
                className={`min-h-10 flex-row items-center rounded-full border px-4 ${on ? 'border-ink bg-ink' : 'border-line-strong bg-surface'}`}
              >
                {on ? <Check size={14} color="#fff" style={{ marginRight: 6 }} /> : <Building2 size={14} color={colors.ink.muted} style={{ marginRight: 6 }} />}
                <T w="medium" className={`text-sm ${on ? 'text-white' : 'text-ink-soft'}`}>
                  {p.name}
                </T>
              </Pressable>
            );
          })}
        </View>
        <Controller
          control={form.control}
          name="expenseLimit"
          render={({ field, fieldState }) => (
            <Field
              label={t('team.expenseLimit')}
              prefix="₹"
              keyboardType="number-pad"
              placeholder="2,000"
              value={field.value}
              onChangeText={field.onChange}
              error={fieldError(t, fieldState.error?.message)}
            />
          )}
        />
        <Button icon={Send} title={t('team.sendInvite')} onPress={onSubmit} loading={invite.isPending} />
        {sent?.whatsappUrl ? (
          <Button variant="brand" icon={MessageCircle} title={t('team.shareOnWhatsApp')} onPress={() => Linking.openURL(sent.whatsappUrl!)} />
        ) : null}
      </Card>

      <Section title={t('team.members')}>
        {managers.length === 0 ? (
          <Card>
            <T className="text-sm text-ink-muted">{t('team.empty')}</T>
          </Card>
        ) : (
          managers.map((m) => (
            <Card key={m.id} className="mb-3">
              <View className="flex-row items-center">
                <Avatar name={m.name ?? m.phone} size={44} />
                <View className="ml-3 flex-1">
                  <T w="semibold" className="text-[15px]">
                    {m.name ?? m.phone}
                  </T>
                  <T className="text-[13px] text-ink-muted">
                    {m.phone}
                    {m.expenseLimitPaise != null ? ` · ${formatINR(m.expenseLimitPaise)}` : ''}
                  </T>
                </View>
                <Pill tone="brand" label={t(`more.role.${m.role}`)} />
              </View>
              <View className="mt-3 flex-row gap-2">
                <View className="flex-1">
                  <Button size="md" variant="secondary" icon={LogOut} title={t('team.signOutDevices')} onPress={() => signOut.mutate(m.id)} loading={signOut.isPending} />
                </View>
                <View className="flex-1">
                  <Button size="md" variant="danger" icon={Trash2} title={t('team.removeMember')} onPress={() => remove.mutate(m.id)} loading={remove.isPending} />
                </View>
              </View>
            </Card>
          ))
        )}
      </Section>

      {pendingInvites.length > 0 ? (
        <Section title={t('team.invites')}>
          <ListGroup>
            {pendingInvites.map((inv, i) => (
              <ListItem
                key={inv.id}
                title={inv.phone}
                last={i === pendingInvites.length - 1}
                right={
                  <View className="flex-row items-center gap-2">
                    <Pill tone={STATUS_TONE[inv.status]} label={t(`team.inviteStatus.${inv.status}`)} />
                    {inv.status === 'PENDING' ? (
                      <Pressable accessibilityLabel={t('team.revoke')} onPress={() => revoke.mutate(inv.id)} hitSlop={10} className="h-8 w-8 items-center justify-center rounded-full bg-surface-sunken">
                        <X size={16} color={colors.ink.muted} />
                      </Pressable>
                    ) : null}
                  </View>
                }
              />
            ))}
          </ListGroup>
        </Section>
      ) : null}
    </Screen>
  );
}
