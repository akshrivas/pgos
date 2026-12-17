import { formatDisplayDate, formatINR, todayIST } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { CreditCard, IndianRupee, MessageCircle, Phone, RotateCcw, Undo2, UserX } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, View } from 'react-native';
import { StudentLinkCard } from '../../src/features/StudentLinkCard';
import { DateField } from '../../src/features/DateField';
import { messKey, messPath, rupeesToPaise, type MessEntry, type MessMemberDetail, type MessPlan } from '../../src/features/mess';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { prettyPhone } from '../../src/lib/phone';
import { uuid } from '../../src/lib/uuid';
import { Avatar, Button, Card, Choice, ErrorBanner, Field, Loading, Num, Pill, Screen, Section, T, tap } from '../../src/ui';

/** One member (MS-1, MS-4): what they owe, card, plan, stop, and every bill and payment. */
export default function MessMemberScreen() {
  const { t, i18n } = useTranslation();
  const { pid, id } = useLocalSearchParams<{ pid: string; id: string }>();
  const qc = useQueryClient();
  const key = messKey(pid, 'member', id);
  const q = useQuery({ queryKey: key, queryFn: () => api<MessMemberDetail>(messPath(pid, `/members/${id}`)) });
  const plans = useQuery({ queryKey: messKey(pid, 'plans'), queryFn: () => api<MessPlan[]>(messPath(pid, '/plans')) });
  const [panel, setPanel] = useState<'none' | 'plan' | 'stop'>('none');
  const [planId, setPlanId] = useState<string | null>(null);
  const [price, setPrice] = useState('');
  const [endDate, setEndDate] = useState(todayIST());
  const [reversing, setReversing] = useState<MessEntry | null>(null);
  const [reason, setReason] = useState('');
  const cardKey = useMemo(() => uuid(), []);

  const done = () => {
    setPanel('none');
    setReversing(null);
    setReason('');
    return qc.invalidateQueries({ queryKey: ['mess', pid] });
  };
  const changePlan = useMutation({
    mutationFn: () => api(messPath(pid, `/members/${id}/plan`), { method: 'PUT', body: { planId: planId ?? q.data!.plan.id, pricePaise: price.trim() ? rupeesToPaise(price) : null } }),
    onSuccess: done,
  });
  const end = useMutation({ mutationFn: (d: string | null) => api(messPath(pid, `/members/${id}/end`), { method: 'PUT', body: { endDate: d } }), onSuccess: done });
  const card = useMutation({ mutationFn: () => api(messPath(pid, `/members/${id}/card`), { method: 'POST', idempotencyKey: cardKey, body: {} }), onSuccess: done });
  const reverse = useMutation({
    mutationFn: (e: MessEntry) => api(messPath(pid, `/${e.type === 'PAYMENT' ? 'payments' : 'charges'}/${e.id}/reverse`), { method: 'POST', body: { reason } }),
    onSuccess: done,
  });

  const m = q.data;
  if (!m) return q.error ? <ErrorBanner message={errorMessage(t, q.error)} /> : <Loading />;
  const err = changePlan.error ?? end.error ?? card.error ?? reverse.error;
  const stopped = !!m.endDate && m.endDate < todayIST();
  const active = (plans.data ?? []).filter((p) => p.active);

  return (
    <Screen edges={['bottom']}>
      {err ? <ErrorBanner message={errorMessage(t, err)} /> : null}
      <Card className="mb-4">
        <View className="flex-row items-center">
          <Avatar name={m.name} size={52} />
          <View className="ml-3 flex-1">
            <T w="semibold" className="text-[18px]">
              {m.name}
            </T>
            <T className="text-[13px] text-ink-muted">{prettyPhone(m.phone)}</T>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('mess.call')} onPress={() => void Linking.openURL(`tel:${m.phone}`)} className="h-11 w-11 items-center justify-center rounded-full bg-surface-sunken">
            <Phone size={18} color="#334155" />
          </Pressable>
        </View>
        <View className="mt-4 flex-row items-end justify-between">
          <View>
            <T w="medium" className="text-xs text-ink-muted">
              {m.balancePaise > 0 ? t('mess.dueNow') : m.balancePaise < 0 ? t('mess.advanceLabel') : t('mess.paidUp')}
            </T>
            <Num className={`text-[32px] ${m.balancePaise > 0 ? 'text-notice' : 'text-ink'}`}>{formatINR(Math.abs(m.balancePaise))}</Num>
          </View>
          {m.mealsLeft !== null ? <Pill tone={m.mealsLeft <= 3 ? 'notice' : 'brand'} caps={false} label={t('mess.mealsLeft', { count: m.mealsLeft })} /> : null}
        </View>
        <View className="mt-3 flex-row flex-wrap gap-2">
          <Pill tone="ink" caps={false} label={`${m.plan.name} · ${formatINR(m.pricePaise)}`} />
          <Pill tone="ink" caps={false} label={t('mess.since', { date: formatDisplayDate(m.startDate) })} />
          {m.endDate ? <Pill tone="notice" caps={false} label={t('mess.lastDay', { date: formatDisplayDate(m.endDate) })} /> : null}
        </View>
        {m.address ? <T className="mt-3 text-[13px] text-ink-soft">{m.address}</T> : null}
        {m.guardianPhone ? <T className="mt-1 text-[13px] text-ink-soft">{t('mess.parentLine', { name: m.guardianName || '—', phone: prettyPhone(m.guardianPhone) })}</T> : null}
      </Card>

      <Button icon={IndianRupee} title={t('mess.collect')} onPress={() => router.push({ pathname: '/platform/mess-pay', params: { pid, memberId: m.id } })} />
      {m.plan.kind === 'PACK' && !stopped ? <Button variant="secondary" icon={CreditCard} title={t('mess.newCard', { count: m.plan.mealCount ?? 0, amount: formatINR(m.pricePaise) })} loading={card.isPending} onPress={() => card.mutate()} /> : null}
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button size="md" variant="secondary" title={t('mess.changePlan')} onPress={() => setPanel(panel === 'plan' ? 'none' : 'plan')} />
        </View>
        <View className="flex-1">
          {m.endDate ? (
            <Button size="md" variant="secondary" icon={RotateCcw} title={t('mess.restart')} loading={end.isPending} onPress={() => end.mutate(null)} />
          ) : (
            <Button size="md" variant="secondary" icon={UserX} title={t('mess.stop')} onPress={() => setPanel(panel === 'stop' ? 'none' : 'stop')} />
          )}
        </View>
      </View>

      {panel === 'plan' ? (
        <Card className="mt-2">
          <Choice variant="chips" options={active.map((p) => ({ value: p.id, label: `${p.name} · ${formatINR(p.pricePaise)}` }))} value={planId ?? m.plan.id} onChange={setPlanId} />
          <Field label={t('mess.customPrice')} value={price} onChangeText={setPrice} keyboardType="number-pad" prefix="₹" hint={t('mess.planChangeHint')} />
          <Button title={t('common.save')} loading={changePlan.isPending} onPress={() => changePlan.mutate()} />
        </Card>
      ) : null}
      {panel === 'stop' ? (
        <Card className="mt-2">
          <DateField label={t('mess.lastDayLabel')} value={endDate} onChange={setEndDate} />
          <T className="mb-3 text-[13px] leading-5 text-ink-muted">{t('mess.stopHint')}</T>
          <Button variant="danger" title={t('mess.stopConfirm')} loading={end.isPending} onPress={() => end.mutate(endDate)} />
        </Card>
      ) : null}

      <View className="h-4" />
      <Section title={t('mess.history')}>
        {m.entries.length === 0 ? (
          <T className="text-ink-muted">{t('mess.noHistory')}</T>
        ) : (
          m.entries.map((e) => {
            const isPay = e.type === 'PAYMENT';
            const title = isPay
              ? `${t(`pay.methods.${e.method}`)}${e.receiptNo ? ` · ${e.receiptNo}` : ''}`
              : e.kind === 'PLAN' && e.periodStart && e.periodEnd
                ? t('mess.billFor', { from: formatDisplayDate(e.periodStart), to: formatDisplayDate(e.periodEnd) })
                : e.kind === 'PACK'
                  ? t('mess.cardBill', { count: Math.abs(e.meals) })
                  : e.note;
            return (
              <Card key={e.id} className="mb-2">
                <Pressable
                  disabled={e.reversal || e.reversed}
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
        <T className="mt-1 text-[12px] text-ink-muted">{t('mess.reverseHint')}</T>
      </Section>
      {m.balancePaise > 0 ? (
        <Button variant="ghost" icon={MessageCircle} title={t('mess.remind')} onPress={() => router.push({ pathname: '/platform/mess-dues', params: { pid } })} />
      ) : null}
      <View className="mt-4">
        <StudentLinkCard path={messPath(pid, `/members/${m.id}/student-link`)} lang={i18n.language === 'hi' ? 'hi' : 'en'} />
      </View>
    </Screen>
  );
}
