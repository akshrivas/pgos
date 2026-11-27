import { formatDisplayDate, formatINR, parseRupees, planSettlement, todayIST, USER_PAYMENT_METHODS, type UserPaymentMethod } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { DoorOpen, MessageCircle, Plus, Trash2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, TextInput, View } from 'react-native';
import { DateField } from '../../src/features/DateField';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import type { Deduction, SettlementPreview } from '../../src/lib/types';
import { uuid } from '../../src/lib/uuid';
import { useAuth, useIsOwner } from '../../src/state/auth';
import { Button, Card, Choice, colors, EmptyState, ErrorBanner, IconTile, Loading, Num, Screen, Section, T, tap } from '../../src/ui';

interface DraftDeduction {
  kind: Deduction['kind'];
  note: string;
  amount: string;
}

function Line({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'warn' }) {
  return (
    <View className="flex-row items-center justify-between py-2">
      <T className="text-[15px] text-ink-soft">{label}</T>
      <Num w="semibold" className={`text-[15px] ${tone === 'good' ? 'text-occupied' : tone === 'warn' ? 'text-notice' : ''}`}>
        {value}
      </Num>
    </View>
  );
}

/**
 * FR-3.8 / §6.5 check-out: Refund = Deposit held − Pending dues − Damages −
 * Short notice − Other. The proposal comes from the server; the Owner edits
 * the deductions and confirms. Managers prepare and see the numbers.
 */
export default function Checkout() {
  const { t } = useTranslation();
  const { stayId, name } = useLocalSearchParams<{ stayId: string; name?: string }>();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const isOwner = useIsOwner();
  const [date, setDate] = useState(todayIST());
  const [deductions, setDeductions] = useState<DraftDeduction[] | null>(null);
  const [refundMethod, setRefundMethod] = useState<UserPaymentMethod>('UPI');
  const key = useRef(uuid());

  const preview = useQuery({
    queryKey: ['org', orgId, 'settlement', stayId, date],
    queryFn: () => api<SettlementPreview>(`/stays/${stayId}/settlement-preview?checkoutDate=${date}`),
  });
  // Reset the editable deductions to the proposal whenever the date changes.
  useEffect(() => {
    if (preview.data) setDeductions(preview.data.deductions.map((d) => ({ kind: d.kind, note: d.note, amount: String(d.amountPaise / 100) })));
  }, [preview.data]);

  const parsed: Deduction[] = (deductions ?? []).flatMap((d) => {
    const a = parseRupees(d.amount);
    return a && a > 0 && d.note.trim().length >= 2 ? [{ kind: d.kind, note: d.note.trim(), amountPaise: a }] : [];
  });
  const p = preview.data;
  const plan = p
    ? planSettlement({
        depositHeldPaise: p.depositHeldPaise,
        // Rebuild the pre-reversal balance from the preview.
        balancePaise: p.pendingDuesPaise - p.creditPaise + p.rentReversals.reduce((s, r) => s + r.amountPaise, 0),
        rentReversals: p.rentReversals,
        deductions: parsed,
      })
    : null;

  const confirm = useMutation({
    mutationFn: () =>
      api<{ whatsapp: { url: string }; depositRefundPaise: number }>(`/stays/${stayId}/checkout`, {
        method: 'POST',
        idempotencyKey: key.current,
        body: { checkoutDate: date, deductions: parsed, refundMethod },
      }),
    // Refresh everything except this stay's preview, which no longer exists once it is closed.
    onSuccess: () => qc.invalidateQueries({ queryKey: ['org', orgId], predicate: (q) => q.queryKey[2] !== 'settlement' }),
  });

  if (confirm.data) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState icon={DoorOpen} title={t('checkout.done')} hint={`${t('checkout.refund')}: ${formatINR(confirm.data.depositRefundPaise)}`} />
        <View className="mt-4">
          <Button variant="brand" icon={MessageCircle} title={t('checkout.sendSummary')} onPress={() => Linking.openURL(confirm.data!.whatsapp.url)} />
          <Button variant="ghost" title={t('pay.done')} onPress={() => router.back()} />
        </View>
      </Screen>
    );
  }

  const setDed = (i: number, patch: Partial<DraftDeduction>) => setDeductions((ds) => (ds ?? []).map((d, j) => (j === i ? { ...d, ...patch } : d)));

  return (
    <Screen edges={['bottom']}>
      {confirm.error ? <ErrorBanner message={errorMessage(t, confirm.error)} /> : null}
      {name ? (
        <T w="bold" className="mb-4 text-[22px]" style={{ letterSpacing: -0.4 }}>
          {name}
        </T>
      ) : null}
      <DateField label={t('checkout.date')} value={date} onChange={setDate} />
      {preview.isLoading || !p || !plan ? (
        preview.error ? <ErrorBanner message={errorMessage(t, preview.error)} /> : <Loading />
      ) : (
        <>
          <T className="mb-4 text-[13px] text-ink-muted">{p.noticeDate ? t('checkout.noticeInfo', { date: formatDisplayDate(p.noticeDate) }) : t('checkout.noNotice')}</T>

          <Section title={t('checkout.deductions')}>
            {(deductions ?? []).map((d, i) => (
              <Card key={i} className="mb-2">
                <View className="flex-row items-center">
                  <View className="flex-1">
                    <Choice
                      variant="chips"
                      options={[
                        { value: 'DAMAGE' as const, label: t('checkout.damage') },
                        { value: 'SHORT_NOTICE' as const, label: t('checkout.shortNotice') },
                        { value: 'OTHER' as const, label: t('checkout.other') },
                      ]}
                      value={d.kind}
                      onChange={(kind) => setDed(i, { kind })}
                    />
                  </View>
                  <Pressable accessibilityLabel={t('common.remove')} onPress={() => setDeductions((ds) => (ds ?? []).filter((_, j) => j !== i))} className="ml-2 h-9 w-9 items-center justify-center rounded-full bg-blocked-bg">
                    <Trash2 size={16} color={colors.blocked.DEFAULT} />
                  </Pressable>
                </View>
                <View className="flex-row gap-2">
                  <TextInput
                    accessibilityLabel={t('checkout.deductionNote')}
                    placeholder={t('checkout.deductionNote')}
                    placeholderTextColor={colors.ink.faint}
                    value={d.note}
                    onChangeText={(note) => setDed(i, { note })}
                    className="min-h-11 flex-[2] rounded-xl border border-line-strong px-3 text-[15px] text-ink"
                    style={{ fontFamily: 'Inter_500Medium', outlineStyle: 'none' } as object}
                  />
                  <TextInput
                    accessibilityLabel={t('charge.amount')}
                    placeholder="₹"
                    placeholderTextColor={colors.ink.faint}
                    keyboardType="number-pad"
                    value={d.amount}
                    onChangeText={(amount) => setDed(i, { amount })}
                    className="min-h-11 min-w-0 flex-1 rounded-xl border border-line-strong px-3 text-right text-[15px] text-ink"
                    style={{ fontFamily: 'Inter_600SemiBold', outlineStyle: 'none' } as object}
                  />
                </View>
              </Card>
            ))}
            <Button
              variant="secondary"
              icon={Plus}
              title={t('checkout.addDeduction')}
              onPress={() => {
                tap();
                setDeductions((ds) => [...(ds ?? []), { kind: 'DAMAGE', note: '', amount: '' }]);
              }}
            />
          </Section>

          <Section title={t('checkout.summary')}>
            <Card>
              <Line label={t('checkout.depositHeld')} value={formatINR(plan.depositHeldPaise)} />
              <Line label={t('checkout.pendingDues')} value={`− ${formatINR(plan.pendingDuesPaise)}`} />
              {p.rentReversals.length ? <Line label={t('checkout.rentBack')} value={formatINR(p.rentReversals.reduce((s, r) => s + r.amountPaise, 0))} /> : null}
              <Line label={t('checkout.deductions')} value={`− ${formatINR(plan.totalDeductionsPaise)}`} />
              <View className="my-2 h-px bg-line" />
              <View className="flex-row items-center py-1">
                <IconTile icon={DoorOpen} tone={plan.remainingDuesPaise > 0 ? 'notice' : 'brand'} size={36} />
                <T w="semibold" className="ml-3 flex-1 text-[15px]">
                  {plan.remainingDuesPaise > 0 ? t('checkout.stillOwes') : t('checkout.refund')}
                </T>
                <Num className={`text-[24px] ${plan.remainingDuesPaise > 0 ? 'text-notice' : 'text-occupied'}`}>
                  {formatINR(plan.remainingDuesPaise > 0 ? plan.remainingDuesPaise : plan.depositRefundPaise)}
                </Num>
              </View>
              {plan.creditToReturnPaise > 0 ? <Line label={t('checkout.creditBack')} value={formatINR(plan.creditToReturnPaise)} tone="good" /> : null}
            </Card>
          </Section>

          {isOwner ? (
            <>
              {plan.depositRefundPaise > 0 ? (
                <Choice label={t('checkout.refundMethod')} options={USER_PAYMENT_METHODS.map((m) => ({ value: m, label: t(`pay.methods.${m}`) }))} value={refundMethod} onChange={setRefundMethod} />
              ) : null}
              <Button variant="danger" icon={DoorOpen} title={t('checkout.confirm')} onPress={() => confirm.mutate()} loading={confirm.isPending} />
            </>
          ) : (
            <Card className="border-notice/20 bg-notice-bg">
              <T className="text-[13px] text-notice">{t('checkout.ownerOnly')}</T>
            </Card>
          )}
        </>
      )}
    </Screen>
  );
}
