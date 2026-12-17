import { formatDisplayDate, formatINR, formatKg } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { IndianRupee, Phone, Plus, Undo2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, View } from 'react-native';
import { StudentLinkCard } from '../../src/features/StudentLinkCard';
import { laundryKey, laundryPath, type LaundryCustomerDetail, type LaundryEntry, type LaundryPlanRow } from '../../src/features/laundry';
import { rupeesToPaise } from '../../src/features/mess';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { prettyPhone } from '../../src/lib/phone';
import { Avatar, Button, Card, Choice, ErrorBanner, Field, Loading, Num, Pill, ProgressBar, Screen, Section, T, tap } from '../../src/ui';

/** One customer (LD-1, LD-4, LD-5): what they owe, plan and kg left, orders, bills and payments. */
export default function LaundryCustomerScreen() {
  const { t, i18n } = useTranslation();
  const { pid, id } = useLocalSearchParams<{ pid: string; id: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: laundryKey(pid, 'customer', id), queryFn: () => api<LaundryCustomerDetail>(laundryPath(pid, `/customers/${id}`)) });
  const plans = useQuery({ queryKey: laundryKey(pid, 'plans'), queryFn: () => api<LaundryPlanRow[]>(laundryPath(pid, '/plans')) });
  const [planOpen, setPlanOpen] = useState(false);
  const [planId, setPlanId] = useState<string | null>(null);
  const [price, setPrice] = useState('');
  const [reversing, setReversing] = useState<LaundryEntry | null>(null);
  const [reason, setReason] = useState('');

  const done = () => {
    setPlanOpen(false);
    setReversing(null);
    setReason('');
    return qc.invalidateQueries({ queryKey: ['laundry', pid] });
  };
  const changePlan = useMutation({
    mutationFn: (v: string) => api(laundryPath(pid, `/customers/${id}/plan`), { method: 'PUT', body: { planId: v === 'none' ? null : v, pricePaise: v !== 'none' && price.trim() ? rupeesToPaise(price) : null } }),
    onSuccess: done,
  });
  const reverse = useMutation({
    mutationFn: (e: LaundryEntry) => api(laundryPath(pid, `/${e.type === 'PAYMENT' ? 'payments' : 'charges'}/${e.id}/reverse`), { method: 'POST', body: { reason } }),
    onSuccess: done,
  });

  const c = q.data;
  if (!c) return q.error ? <ErrorBanner message={errorMessage(t, q.error)} /> : <Loading />;
  const err = changePlan.error ?? reverse.error;
  const current = c.onPlan && c.plan ? c.plan.id : 'none';
  const choice = planId ?? current;

  return (
    <Screen edges={['bottom']}>
      {err ? <ErrorBanner message={errorMessage(t, err)} /> : null}
      <Card className="mb-4">
        <View className="flex-row items-center">
          <Avatar name={c.name} size={52} />
          <View className="ml-3 flex-1">
            <T w="semibold" className="text-[18px]">
              {c.name}
            </T>
            <T className="text-[13px] text-ink-muted">{prettyPhone(c.phone)}</T>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('mess.call')} onPress={() => void Linking.openURL(`tel:${c.phone}`)} className="h-11 w-11 items-center justify-center rounded-full bg-surface-sunken">
            <Phone size={18} color="#334155" />
          </Pressable>
        </View>
        <View className="mt-4">
          <T w="medium" className="text-xs text-ink-muted">
            {c.balancePaise > 0 ? t('mess.dueNow') : c.balancePaise < 0 ? t('mess.advanceLabel') : t('mess.paidUp')}
          </T>
          <Num className={`text-[32px] ${c.balancePaise > 0 ? 'text-notice' : 'text-ink'}`}>{formatINR(Math.abs(c.balancePaise))}</Num>
        </View>
        {c.address ? <T className="mt-2 text-[13px] text-ink-soft">{c.address}</T> : null}
      </Card>

      {c.onPlan && c.plan ? (
        <Card className="mb-4">
          <View className="flex-row items-center justify-between">
            <T w="semibold">{c.plan.name}</T>
            <T className="text-ink-muted">{formatINR(c.planPricePaise ?? c.plan.pricePaise)}</T>
          </View>
          {c.quotaLeftGrams !== null ? (
            <>
              <View className="my-2">
                <ProgressBar value={(c.quotaUsedGrams / c.plan.quotaGrams) * 100} />
              </View>
              <T className="text-[13px] text-ink-soft">
                {t('laundry.quotaLine', { used: formatKg(c.quotaUsedGrams), total: formatKg(c.plan.quotaGrams), left: formatKg(c.quotaLeftGrams), date: c.periodEnd ? formatDisplayDate(c.periodEnd) : '' })}
              </T>
            </>
          ) : (
            <T className="mt-1 text-[13px] text-ink-muted">{t('laundry.noQuotaNow')}</T>
          )}
          {c.planEnd ? <T className="mt-1 text-[13px] text-notice">{t('laundry.planEnds', { date: formatDisplayDate(c.planEnd) })}</T> : null}
        </Card>
      ) : null}

      <Button icon={Plus} title={t('laundry.newOrder')} onPress={() => router.push({ pathname: '/platform/laundry-order-new', params: { pid, customerId: c.id } })} />
      <Button variant="secondary" icon={IndianRupee} title={t('mess.collect')} onPress={() => router.push({ pathname: '/platform/laundry-pay', params: { pid, customerId: c.id } })} />
      <Button variant="ghost" title={c.onPlan ? t('laundry.changePlan') : t('laundry.startPlan')} onPress={() => setPlanOpen(!planOpen)} />
      {planOpen ? (
        <Card className="mb-2">
          <Choice
            variant="chips"
            options={[{ value: 'none', label: c.onPlan ? t('laundry.stopPlan') : t('laundry.payPerOrder') }, ...(plans.data ?? []).filter((p) => p.active).map((p) => ({ value: p.id, label: `${p.name} · ${formatINR(p.pricePaise)}` }))]}
            value={choice}
            onChange={setPlanId}
          />
          {choice !== 'none' ? <Field label={t('mess.customPrice')} value={price} onChangeText={setPrice} keyboardType="number-pad" prefix="₹" /> : null}
          <T className="mb-3 text-[13px] leading-5 text-ink-muted">{choice === 'none' ? t('laundry.stopPlanHint') : c.onPlan ? t('mess.planChangeHint') : t('laundry.startPlanHint')}</T>
          <Button title={t('common.save')} disabled={choice === current && !price.trim()} loading={changePlan.isPending} onPress={() => changePlan.mutate(choice)} />
        </Card>
      ) : null}

      {c.orders.length ? (
        <Section title={t('laundry.ordersTitle')}>
          {c.orders.map((o) => (
            <Pressable key={o.id} onPress={() => router.push({ pathname: '/platform/laundry-order', params: { pid, id: o.id } })}>
              <Card className="mb-2 flex-row items-center">
                <View className="flex-1">
                  <T w="medium">
                    {o.orderNo} · {[o.pieces ? t('laundry.piecesPill', { count: o.pieces }) : '', o.grams ? formatKg(o.grams) : ''].filter(Boolean).join(', ')}
                  </T>
                  <T className="text-[12px] text-ink-muted">{formatDisplayDate(o.receivedOn)}</T>
                </View>
                <Pill tone={o.status === 'CANCELLED' ? 'blocked' : o.status === 'DELIVERED' ? 'occupied' : o.late ? 'notice' : 'brand'} caps={false} label={t(`laundry.step${o.status}`)} />
              </Card>
            </Pressable>
          ))}
        </Section>
      ) : null}

      <Section title={t('mess.history')}>
        {c.entries.length === 0 ? (
          <T className="text-ink-muted">{t('mess.noHistory')}</T>
        ) : (
          c.entries.map((e) => {
            const isPay = e.type === 'PAYMENT';
            const title = isPay
              ? `${t(`pay.methods.${e.method}`)}${e.receiptNo ? ` · ${e.receiptNo}` : ''}`
              : e.kind === 'PLAN' && e.periodStart && e.periodEnd
                ? t('mess.billFor', { from: formatDisplayDate(e.periodStart), to: formatDisplayDate(e.periodEnd) })
                : e.kind === 'ORDER'
                  ? t('laundry.orderBill', { no: e.orderNo ?? '' })
                  : e.note;
            const canReverse = !e.reversal && !e.reversed && !(e.type === 'CHARGE' && e.kind === 'ORDER');
            return (
              <Card key={e.id} className="mb-2">
                <Pressable
                  disabled={!canReverse}
                  onPress={() => {
                    tap();
                    setReversing(reversing?.id === e.id ? null : e);
                  }}
                  className="flex-row items-center"
                >
                  <View className="flex-1">
                    <T w="medium" className={`text-[14px] ${e.reversed ? 'text-ink-muted line-through' : ''}`}>
                      {e.reversal ? t('mess.reversal', { note: e.note }) : title}
                    </T>
                    <T className="text-[12px] text-ink-muted">{formatDisplayDate(e.date)}</T>
                  </View>
                  <Num className={`text-[15px] ${isPay ? 'text-occupied' : ''}`}>
                    {isPay ? '− ' : '+ '}
                    {formatINR(Math.abs(e.amountPaise))}
                  </Num>
                </Pressable>
                {reversing?.id === e.id ? (
                  <View className="mt-3">
                    <Field label={t('mess.reverseReason')} value={reason} onChangeText={setReason} />
                    <Button size="md" variant="danger" icon={Undo2} title={t('mess.reverse')} disabled={reason.trim().length < 3} loading={reverse.isPending} onPress={() => reverse.mutate(e)} />
                  </View>
                ) : null}
              </Card>
            );
          })
        )}
        <T className="mt-1 text-[12px] text-ink-muted">{t('laundry.reverseHint')}</T>
      </Section>
      <View className="mt-4">
        <StudentLinkCard path={laundryPath(pid, `/customers/${c.id}/student-link`)} lang={i18n.language === 'hi' ? 'hi' : 'en'} />
      </View>
    </Screen>
  );
}
