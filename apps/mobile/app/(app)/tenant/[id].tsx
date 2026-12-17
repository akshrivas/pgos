import { formatDisplayDate, formatINR } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ArrowLeftRight, BedDouble, BellRing, CalendarX2, DoorOpen, Eye, Gift, IndianRupee, MessageCircle, Phone, Plus, RotateCcw, Star, TrendingUp, UserPlus, Users } from 'lucide-react-native';
import { agoKey, sendReminder } from '../../../src/features/remind';
import { OutboxBanner } from '../../../src/features/OutboxBanner';
import { StudentLinkCard } from '../../../src/features/StudentLinkCard';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, View } from 'react-native';
import { tenantKeys, useTenant } from '../../../src/features/queries';
import { api } from '../../../src/lib/api';
import { errorMessage } from '../../../src/lib/errors';
import type { LedgerEntry } from '../../../src/lib/types';
import { useAuth, useIsOwner } from '../../../src/state/auth';
import { Avatar, Button, Card, colors, EmptyState, ErrorBanner, IconTile, ListGroup, ListItem, Loading, Num, Pill, Screen, Section, T, tap, type PillTone } from '../../../src/ui';

const STATUS_TONE: Record<string, PillTone> = { ACTIVE: 'occupied', NOTICE: 'notice', PAST: 'vacant', NEW: 'ink' };
const CHARGE_TONE: Record<string, PillTone> = { PAID: 'occupied', PARTIAL: 'notice', DUE: 'ink', OVERDUE: 'blocked' };

function ContactButton({ icon: Icon, label, onPress }: { icon: typeof Phone; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tap();
        onPress();
      }}
      className="min-h-11 flex-1 flex-row items-center justify-center rounded-xl border border-line-strong bg-surface active:bg-surface-sunken"
    >
      <Icon size={17} color={colors.ink.DEFAULT} />
      <T w="semibold" className="ml-2 text-sm">
        {label}
      </T>
    </Pressable>
  );
}

function LedgerRow({ e, last }: { e: LedgerEntry; last: boolean }) {
  const { t } = useTranslation();
  const isPayment = e.type === 'PAYMENT';
  const title = e.reversesId ? `${t('tenant.reversed')} · ${t(`tenant.kind.${e.kind}`)}` : t(`tenant.kind.${e.kind}`);
  const sub =
    e.periodStart && e.periodEnd ? `${formatDisplayDate(e.periodStart)} – ${formatDisplayDate(e.periodEnd)}` : (e.note ?? formatDisplayDate(e.date));
  return (
    <View className={`flex-row items-center px-4 py-3.5 ${last ? '' : 'border-b border-line'}`}>
      <View className="flex-1 pr-3">
        <T w="medium" className="text-[15px]">
          {title}
        </T>
        <T numberOfLines={1} className="mt-0.5 text-[13px] text-ink-muted">
          {sub}
        </T>
      </View>
      <View className="items-end">
        <Num w="semibold" className={`text-[15px] ${isPayment ? 'text-occupied' : 'text-ink'}`}>
          {isPayment && e.amountPaise > 0 ? `+${formatINR(e.amountPaise)}` : formatINR(e.amountPaise)}
        </Num>
        {e.status && !e.reversesId ? (
          <View className="mt-1">
            <Pill tone={CHARGE_TONE[e.status] ?? 'ink'} label={t(`tenant.chargeStatus.${e.status}`)} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** FR-3.4 tenant profile: contact, current bed, rent, balance, deposit, ledger and stay history. */
export default function TenantProfileScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const isOwner = useIsOwner();
  const profile = useTenant(id);
  const [fullId, setFullId] = useState<string | null>(null);

  const reveal = useMutation({
    mutationFn: () => api<{ idNumber: string }>(`/tenants/${id}/id-number`),
    onSuccess: (r) => setFullId(r.idNumber),
  });
  // Rating link for a stay of 30+ days, or a past stay; opens WhatsApp with the private link.
  const askRating = useMutation({
    mutationFn: (stayId: string) => api<{ whatsappUrl: string; submitted: boolean }>(`/stays/${stayId}/rating-invite`, { method: 'POST' }),
    onSuccess: (r) => void Linking.openURL(r.whatsappUrl),
  });
  // Referral link for a current tenant ("bring a friend"); opens WhatsApp with their link.
  const shareReferral = useMutation({
    mutationFn: (stayId: string) => api<{ whatsappUrl: string }>(`/stays/${stayId}/referral-link`, { method: 'POST' }),
    onSuccess: (r) => void Linking.openURL(r.whatsappUrl),
  });
  const withdraw = useMutation({
    mutationFn: (stayId: string) => api(`/stays/${stayId}/notice/withdraw`, { method: 'POST' }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: tenantKeys.all(orgId) });
      await qc.invalidateQueries({ queryKey: ['org', orgId, 'grid'] });
    },
  });

  if (profile.isLoading || !profile.data) {
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: '' }} />
        {profile.error ? <ErrorBanner message={errorMessage(t, profile.error)} /> : <Loading />}
      </Screen>
    );
  }

  const { tenant, status, currentStay: stay, history } = profile.data;
  const phoneDigits = tenant.phone.replace(/\D/g, '');
  const where = stay?.room ? (stay.bed ? t('tenant.roomBed', { room: stay.room.number, bed: stay.bed.label }) : t('tenant.roomWhole', { room: stay.room.number })) : null;

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: tenant.name }} />
      <OutboxBanner />

      <Card className="mb-5">
        <View className="flex-row items-center">
          <Avatar name={tenant.name} size={56} />
          <View className="ml-4 flex-1">
            <T w="bold" className="text-xl" style={{ letterSpacing: -0.3 }}>
              {tenant.name}
            </T>
            <T className="mt-0.5 text-sm text-ink-muted">{tenant.phone}</T>
            <View className="mt-2">
              <Pill tone={STATUS_TONE[status] ?? 'ink'} label={t(`tenant.status.${status}`)} />
            </View>
          </View>
        </View>
        <View className="mt-4 flex-row gap-2">
          <ContactButton icon={Phone} label={t('tenant.call')} onPress={() => Linking.openURL(`tel:${tenant.phone}`)} />
          <ContactButton icon={MessageCircle} label={t('tenant.whatsapp')} onPress={() => Linking.openURL(`https://wa.me/${phoneDigits}`)} />
        </View>
      </Card>

      <StudentLinkCard path={`/tenants/${tenant.id}/student-link`} />

      {stay ? (
        <>
          <Section title={t('tenant.currentStay')}>
            <Card>
              <View className="flex-row items-center">
                <IconTile icon={BedDouble} tone="brand" />
                <View className="ml-3 flex-1">
                  <T w="semibold" className="text-[16px]">
                    {where}
                  </T>
                  <T className="text-[13px] text-ink-muted">
                    {stay.property.name} · {t('tenant.since', { date: formatDisplayDate(stay.checkInDate) })}
                  </T>
                </View>
              </View>
              {stay.status === 'NOTICE' && stay.expectedCheckoutDate ? (
                <View className="mt-3 rounded-xl bg-notice-bg px-3 py-2">
                  <T w="medium" className="text-[13px] text-notice">
                    {t('tenant.expectedCheckout', { date: formatDisplayDate(stay.expectedCheckoutDate) })}
                  </T>
                </View>
              ) : null}
              <View className="my-4 h-px bg-line" />
              <View className="flex-row">
                <View className="flex-1">
                  <T className="text-xs text-ink-muted">{t('tenant.balance')}</T>
                  <Num className={`mt-1 text-xl ${stay.balancePaise > 0 ? 'text-notice' : 'text-occupied'}`}>
                    {stay.balancePaise >= 0 ? formatINR(stay.balancePaise) : `+${formatINR(-stay.balancePaise)}`}
                  </Num>
                </View>
                <View className="flex-1">
                  <T className="text-xs text-ink-muted">{t('tenant.rent')}</T>
                  <Num className="mt-1 text-xl">{formatINR(stay.rentPaise ?? 0)}</Num>
                </View>
              </View>
              <View className="mt-3">
                <T className="text-xs text-ink-muted">{t('tenant.deposit')}</T>
                <T w="medium" className="mt-0.5 text-sm">
                  {t('tenant.depositOf', { held: formatINR(stay.depositHeldPaise), agreed: formatINR(stay.depositAgreedPaise) })}
                </T>
              </View>
            </Card>
          </Section>

          {withdraw.error ? <ErrorBanner message={errorMessage(t, withdraw.error)} /> : null}
          {askRating.error ? <ErrorBanner message={errorMessage(t, askRating.error)} /> : null}
          {shareReferral.error ? <ErrorBanner message={errorMessage(t, shareReferral.error)} /> : null}
          <Section title={t('tenant.actions')}>
            <ListGroup>
              <ListItem icon={IndianRupee} tone="brand" title={t('collect.button')} onPress={() => router.push({ pathname: '/collect', params: { stayId: stay.id } })} />
              {stay.duesPaise > 0 ? (
                <ListItem
                  icon={BellRing}
                  tone="notice"
                  title={t('tenant.sendReminder')}
                  subtitle={stay.lastReminderAt ? t('moneyTab.reminded', { when: t(agoKey(stay.lastReminderAt).key, { count: agoKey(stay.lastReminderAt).count }) }) : undefined}
                  onPress={() => void sendReminder(stay.id).then(() => qc.invalidateQueries({ queryKey: tenantKeys.all(orgId) }))}
                />
              ) : null}
              {stay.duesPaise > 0 && tenant.emergencyPhone ? (
                <ListItem
                  icon={Users}
                  tone="notice"
                  title={t('tenant.remindParent')}
                  subtitle={tenant.emergencyName ?? undefined}
                  onPress={() => void sendReminder(stay.id, 'GUARDIAN').then(() => qc.invalidateQueries({ queryKey: tenantKeys.all(orgId) }))}
                />
              ) : null}
              <ListItem icon={Star} tone="notice" title={t('tenant.askRating')} subtitle={t('tenant.askRatingHint')} onPress={() => askRating.mutate(stay.id)} />
              <ListItem icon={Gift} tone="brand" title={t('tenant.shareReferral')} subtitle={t('tenant.shareReferralHint')} onPress={() => shareReferral.mutate(stay.id)} />
              <ListItem
                icon={UserPlus}
                tone="ink"
                title={t('tenant.referredBy')}
                onPress={() => router.push({ pathname: '/referral-new', params: { stayId: stay.id, tenantId: tenant.id, propertyName: stay.property.name, name: tenant.name } })}
              />
              <ListItem icon={Plus} tone="ink" title={t('tenant.addCharge')} onPress={() => router.push({ pathname: '/add-charge', params: { stayId: stay.id } })} />
              <ListItem icon={ArrowLeftRight} tone="info" title={t('tenant.transfer')} onPress={() => router.push({ pathname: '/stay/[id]/transfer', params: { id: stay.id } })} />
              <ListItem icon={TrendingUp} tone="ink" title={t('tenant.changeRent')} onPress={() => router.push({ pathname: '/stay/[id]/rent', params: { id: stay.id } })} />
              {stay.status === 'NOTICE' ? (
                <ListItem icon={RotateCcw} tone="notice" title={t('tenant.withdrawNotice')} onPress={() => withdraw.mutate(stay.id)} />
              ) : (
                <ListItem icon={CalendarX2} tone="notice" title={t('tenant.giveNotice')} onPress={() => router.push({ pathname: '/stay/[id]/notice', params: { id: stay.id } })} />
              )}
              <ListItem icon={DoorOpen} tone="blocked" title={t('tenant.checkOut')} onPress={() => router.push({ pathname: '/checkout', params: { stayId: stay.id, name: tenant.name } })} last />
            </ListGroup>
          </Section>

          <Section title={t('tenant.ledger')}>
            {stay.ledger.length === 0 ? (
              <Card>
                <T className="text-sm text-ink-muted">{t('tenant.noLedger')}</T>
              </Card>
            ) : (
              <ListGroup>
                {stay.ledger.map((e, i) => (
                  <LedgerRow key={e.id} e={e} last={i === stay.ledger.length - 1} />
                ))}
              </ListGroup>
            )}
          </Section>
        </>
      ) : (
        <View className="mb-6">
          <EmptyState
            icon={BedDouble}
            title={t('tenant.notCheckedIn')}
            hint={t('tenant.notCheckedInHint')}
            action={t('tenant.checkIn')}
            onAction={() => router.push({ pathname: '/check-in', params: { tenantId: tenant.id } })}
          />
        </View>
      )}

      <Section title={t('tenant.details')}>
        <ListGroup>
          {tenant.idMasked ? (
            <ListItem
              title={`${tenant.idType ? t(`tenant.idTypes.${tenant.idType}`) : ''} · ${fullId ?? tenant.idMasked}`}
              right={
                isOwner && !fullId ? (
                  <Pressable onPress={() => reveal.mutate()} hitSlop={10} className="flex-row items-center">
                    <Eye size={16} color={colors.brand.DEFAULT} />
                    <T w="semibold" className="ml-1 text-sm text-brand">
                      {t('tenant.showId')}
                    </T>
                  </Pressable>
                ) : null
              }
            />
          ) : null}
          {tenant.occupation ? <ListItem title={tenant.occupation} subtitle={t('tenant.occupation')} /> : null}
          <ListItem
            title={tenant.emergencyName || tenant.emergencyPhone ? [tenant.emergencyName, tenant.emergencyPhone].filter(Boolean).join(' · ') : t('tenant.addParent')}
            subtitle={t('tenant.emergencyName')}
            onPress={() => router.push({ pathname: '/tenant-parent', params: { id: tenant.id } })}
          />
          {tenant.homeAddress ? <ListItem title={tenant.homeAddress} subtitle={t('tenant.homeAddress')} /> : null}
          <ListItem title={tenant.altPhone ?? '—'} subtitle={t('tenant.altPhone')} last />
        </ListGroup>
      </Section>

      {!stay && history.length > 0 ? (
        <View className="mb-6">
          {askRating.error ? <ErrorBanner message={errorMessage(t, askRating.error)} /> : null}
          <ListGroup>
            <ListItem icon={Star} tone="notice" title={t('tenant.askRating')} subtitle={t('tenant.askRatingPast', { pg: history[0]!.property.name })} onPress={() => askRating.mutate(history[0]!.id)} last />
          </ListGroup>
        </View>
      ) : null}

      {history.length > 0 ? (
        <Section title={t('tenant.history')}>
          <ListGroup>
            {history.map((h, i) => (
              <ListItem
                key={h.id}
                title={`${h.property.name} · ${h.room?.number ?? ''}${h.bed ? `-${h.bed.label}` : ''}`}
                subtitle={`${formatDisplayDate(h.checkInDate)} – ${h.checkOutDate ? formatDisplayDate(h.checkOutDate) : ''}`}
                last={i === history.length - 1}
              />
            ))}
          </ListGroup>
        </Section>
      ) : null}
      {stay ? null : <Button variant="ghost" title={t('common.back')} onPress={() => router.back()} />}
    </Screen>
  );
}
