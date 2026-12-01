import { defaultDepositPaise, formatDisplayDate, formatINR, parseRupees, planCheckInCharge, todayIST } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { BedDouble, CalendarClock, Check, ReceiptText } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { BedPicker, vacantChoices, type BedChoice } from '../../src/features/BedPicker';
import { DateField } from '../../src/features/DateField';
import { PropertySwitcher } from '../../src/features/PropertySwitcher';
import { useRoomGrid, useSelectedProperty, useTenant, useTenants } from '../../src/features/queries';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { uuid } from '../../src/lib/uuid';
import { useAuth } from '../../src/state/auth';
import { useUi } from '../../src/state/ui';
import { Avatar, Button, Card, colors, EmptyState, ErrorBanner, Field, IconTile, Loading, Num, Screen, Section, T, tap } from '../../src/ui';

/** FR-3.3 check-in: tenant → vacant bed → date, rent, deposit → confirm. */
export default function CheckIn() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const params = useLocalSearchParams<{ tenantId?: string; roomId?: string; bedId?: string; propertyId?: string }>();
  const setPropertyId = useUi((s) => s.setPropertyId);
  useEffect(() => {
    if (params.propertyId) setPropertyId(params.propertyId);
  }, [params.propertyId, setPropertyId]);

  const [tenantId, setTenantId] = useState<string | undefined>(params.tenantId);
  const tenant = useTenant(tenantId);
  const candidates = useTenants('', 'ALL');
  const { property, properties } = useSelectedProperty(false);
  const grid = useRoomGrid(property?.id);
  const groups = useMemo(() => vacantChoices(grid.data), [grid.data]);

  const [bed, setBed] = useState<BedChoice | null>(null);
  const [date, setDate] = useState(todayIST());
  const [rent, setRent] = useState('');
  const [deposit, setDeposit] = useState('');
  const [fee, setFee] = useState('');
  const [occupants, setOccupants] = useState('');
  // One key per screen visit: a retry after a network error never checks in twice (FSD §3).
  const idempotencyKey = useRef(uuid()).current;

  // Preselect the bed passed from the room grid.
  useEffect(() => {
    if (bed || !params.roomId) return;
    const match = groups.flatMap((g) => g.items).find((c) => c.roomId === params.roomId && (c.bedId ?? '') === (params.bedId ?? ''));
    if (match) pickBed(match);
  }, [groups, params.roomId, params.bedId]); // eslint-disable-line react-hooks/exhaustive-deps

  const settings = property?.settings;
  const pickBed = (c: BedChoice) => {
    setBed(c);
    setRent(String(c.rentPaise / 100));
    if (settings) setDeposit(String(defaultDepositPaise(settings.deposit, c.rentPaise) / 100));
    if (settings) setFee(String(settings.checkInFeePaise / 100));
  };

  const rentPaise = parseRupees(rent);
  const depositPaise = deposit.trim() ? parseRupees(deposit) : 0;
  const plan = settings && rentPaise && rentPaise > 0 ? planCheckInCharge(date, todayIST(), rentPaise, settings) : null;
  // One-time fee at check-in: only when the property has one, and not for an existing tenant entered back-dated.
  const showFee = !!settings && settings.checkInFeePaise > 0 && !plan?.backdated;
  const feePaise = showFee ? (fee.trim() ? parseRupees(fee) : 0) : undefined;

  const submit = useMutation({
    mutationFn: () =>
      api<{ stay: { id: string } }>('/stays', {
        method: 'POST',
        idempotencyKey,
        body: {
          tenantId,
          roomId: bed!.roomId,
          bedId: bed!.bedId,
          checkInDate: date,
          rentPaise,
          depositAgreedPaise: depositPaise ?? undefined,
          checkInFeePaise: feePaise ?? undefined,
          otherOccupants: occupants.split(',').map((s) => s.trim()).filter(Boolean),
        },
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['org', orgId] });
      router.replace({ pathname: '/tenant/[id]', params: { id: tenantId! } });
    },
  });

  const canSubmit = !!tenantId && !!bed && !!rentPaise && rentPaise > 0 && depositPaise !== null && feePaise !== null;

  if (!tenantId) {
    const free = (candidates.data ?? []).filter((r) => r.status === 'NEW' || r.status === 'PAST');
    return (
      <Screen edges={['bottom']}>
        <Section title={t('checkin.pickTenant')}>
          {candidates.isLoading ? (
            <Loading />
          ) : free.length === 0 ? (
            <EmptyState icon={BedDouble} title={t('checkin.noTenants')} action={t('tenant.add')} onAction={() => router.replace('/tenant-new')} />
          ) : (
            free.map((r) => (
              <Pressable
                key={r.id}
                onPress={() => {
                  tap();
                  setTenantId(r.id);
                }}
                className="mb-2 flex-row items-center rounded-2xl border border-line bg-surface p-3 active:bg-surface-sunken"
              >
                <Avatar name={r.name} size={40} />
                <View className="ml-3">
                  <T w="semibold">{r.name}</T>
                  <T className="text-[13px] text-ink-muted">{r.phone}</T>
                </View>
              </Pressable>
            ))
          )}
        </Section>
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      {submit.error ? <ErrorBanner message={errorMessage(t, submit.error)} /> : null}

      <Card className="mb-6 flex-row items-center">
        <Avatar name={tenant.data?.tenant.name ?? ''} size={44} />
        <View className="ml-3 flex-1">
          <T className="text-xs text-ink-muted">{t('checkin.tenant')}</T>
          <T w="semibold" className="text-[16px]">
            {tenant.data?.tenant.name ?? '…'}
          </T>
        </View>
      </Card>

      <Section title={t('checkin.bed')}>
        <PropertySwitcher properties={properties} selectedId={property?.id ?? null} allowAll={false} />
        {grid.isLoading ? <Loading /> : <BedPicker groups={groups} value={bed} onChange={pickBed} />}
      </Section>

      {bed ? (
        <>
          <DateField label={t('checkin.date')} value={date} onChange={setDate} />
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Field label={t('checkin.rent')} prefix="₹" keyboardType="number-pad" value={rent} onChangeText={setRent} error={rentPaise ? undefined : t('errors.AMOUNT_INVALID')} />
            </View>
            <View className="flex-1">
              <Field label={t('checkin.deposit')} prefix="₹" keyboardType="number-pad" value={deposit} onChangeText={setDeposit} error={depositPaise === null ? t('errors.AMOUNT_INVALID') : undefined} />
            </View>
          </View>
          {showFee ? <Field label={t('checkin.fee')} prefix="₹" keyboardType="number-pad" value={fee} onChangeText={setFee} error={feePaise === null ? t('errors.AMOUNT_INVALID') : undefined} /> : null}
          {bed.bedId === null ? <Field label={t('checkin.occupants')} value={occupants} onChangeText={setOccupants} /> : null}

          {plan ? (
            <Card className="mb-5 border-brand/20 bg-brand-soft">
              <View className="flex-row items-center">
                <IconTile icon={ReceiptText} tone="brand" size={36} />
                <T w="semibold" className="ml-3 flex-1 text-[15px]">
                  {t('checkin.summary')}
                </T>
                <Num className="text-xl text-brand-dark">{formatINR(plan.amountPaise)}</Num>
              </View>
              <View className="mt-3 flex-row items-center">
                <CalendarClock size={15} color={colors.ink.muted} />
                <T className="ml-1.5 text-[13px] text-ink-soft">
                  {t('checkin.period', { from: formatDisplayDate(plan.start), to: formatDisplayDate(plan.end) })} · {t('checkin.dueOn', { date: formatDisplayDate(plan.dueDate) })}
                </T>
              </View>
              {plan.backdated ? <T className="mt-2 text-[13px] text-notice">{t('checkin.backdated')}</T> : null}
              {feePaise ? <T className="mt-2 text-[13px] text-ink-soft">{t('checkin.feeLine', { amount: formatINR(feePaise) })}</T> : null}
            </Card>
          ) : null}

          <Button variant="brand" icon={Check} title={t('checkin.confirm')} onPress={() => submit.mutate()} loading={submit.isPending} disabled={!canSubmit} />
        </>
      ) : null}
    </Screen>
  );
}
