import { formatDisplayDate, formatINR, monthBounds, todayIST } from '@pgos/shared';
import { router } from 'expo-router';
import { BellRing, IndianRupee, ReceiptText, Wallet } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { PropertySwitcher } from '../../../src/features/PropertySwitcher';
import { useDues, usePayments, useSelectedProperty } from '../../../src/features/queries';
import { agoKey, sendReminder } from '../../../src/features/remind';
import { errorMessage } from '../../../src/lib/errors';
import type { DueRow, PaymentRow } from '../../../src/lib/types';
import { useIsOwner } from '../../../src/state/auth';
import { Avatar, Button, Card, Choice, colors, EmptyState, ErrorBanner, Header, ListGroup, Loading, Num, Pill, Screen, T, tap } from '../../../src/ui';

function DueItem({ d, last }: { d: DueRow; last: boolean }) {
  const { t } = useTranslation();
  const [sending, setSending] = useState(false);
  const where = d.roomNumber ? (d.bedLabel ? `${d.roomNumber}-${d.bedLabel}` : d.roomNumber) : d.propertyName;
  const status =
    d.daysOverdue > 0
      ? { tone: 'blocked' as const, label: t('moneyTab.overdueDays', { days: d.daysOverdue }) }
      : d.oldestDueDate === todayIST()
        ? { tone: 'notice' as const, label: t('moneyTab.dueTodayLabel') }
        : { tone: 'ink' as const, label: t('moneyTab.upcoming', { date: formatDisplayDate(d.oldestDueDate ?? todayIST()) }) };
  const ago = d.lastReminderAt ? agoKey(d.lastReminderAt) : null;
  return (
    <View className={`px-4 py-3.5 ${last ? '' : 'border-b border-line'}`}>
      <Pressable onPress={() => router.push({ pathname: '/tenant/[id]', params: { id: d.tenantId } })} className="flex-row items-center">
        <Avatar name={d.tenantName} size={40} />
        <View className="ml-3 flex-1">
          <T w="semibold" className="text-[15px]">
            {d.tenantName}
          </T>
          <T className="text-[13px] text-ink-muted">
            {where}
            {ago ? ` · ${t('moneyTab.reminded', { when: t(ago.key, { count: ago.count }) })}` : ''}
          </T>
        </View>
        <View className="items-end">
          <Num className="text-[17px]">{formatINR(d.duesPaise)}</Num>
          <View className="mt-1">
            <Pill tone={status.tone} caps={false} label={status.label} />
          </View>
        </View>
      </Pressable>
      <View className="mt-3 flex-row gap-2">
        <View className="flex-1">
          <Button
            size="md"
            variant="secondary"
            icon={BellRing}
            title={t('moneyTab.remind')}
            loading={sending}
            onPress={async () => {
              setSending(true);
              await sendReminder(d.stayId).finally(() => setSending(false));
            }}
          />
        </View>
        <View className="flex-1">
          <Button size="md" variant="brand" icon={IndianRupee} title={t('moneyTab.collect')} onPress={() => router.push({ pathname: '/collect', params: { stayId: d.stayId } })} />
        </View>
      </View>
    </View>
  );
}

function PaymentItem({ p, last, isOwner }: { p: PaymentRow; last: boolean; isOwner: boolean }) {
  const { t } = useTranslation();
  const isReversal = !!p.reversesPaymentId;
  return (
    <Pressable
      onPress={() => {
        tap();
        if (isOwner && !isReversal && !p.reversed && p.method !== 'DEPOSIT_ADJUST') router.push({ pathname: '/payment-reverse', params: { id: p.id, label: `${p.tenantName} · ${formatINR(p.amountPaise)}` } });
      }}
      className={`flex-row items-center px-4 py-3.5 active:bg-surface-sunken ${last ? '' : 'border-b border-line'}`}
    >
      <View className="mr-3">
        <View className={`h-10 w-10 items-center justify-center rounded-full ${isReversal ? 'bg-blocked-bg' : p.purpose === 'DEPOSIT' ? 'bg-info-bg' : 'bg-brand-soft'}`}>
          <ReceiptText size={18} color={isReversal ? colors.blocked.DEFAULT : p.purpose === 'DEPOSIT' ? colors.info.DEFAULT : colors.brand.DEFAULT} />
        </View>
      </View>
      <View className="flex-1">
        <T w="semibold" className={`text-[15px] ${p.reversed ? 'text-ink-faint line-through' : ''}`}>
          {p.tenantName}
        </T>
        <T className="text-[13px] text-ink-muted">
          {formatDisplayDate(p.receivedOn)} · {t(`pay.methods.${p.method}`)}
          {p.receiptNo ? ` · ${p.receiptNo}` : ''}
          {p.receivedByName ? ` · ${t('moneyTab.by', { name: p.receivedByName })}` : ''}
        </T>
      </View>
      <View className="items-end">
        <Num w="semibold" className={`text-[15px] ${isReversal ? 'text-blocked' : p.reversed ? 'text-ink-faint' : 'text-occupied'}`}>
          {isReversal ? formatINR(p.amountPaise) : `+${formatINR(p.amountPaise)}`}
        </Num>
        {p.purpose === 'DEPOSIT' ? <T className="text-xs text-info">{t('pay.purposeDEPOSIT')}</T> : null}
        {p.reversed ? <T className="text-xs text-blocked">{t('moneyTab.reversed')}</T> : null}
      </View>
    </Pressable>
  );
}

/** Money tab: dues list (FR-9.2) with reminders (FR-10.1, 10.2) and this month's payments (FR-9.3). */
export default function Money() {
  const { t } = useTranslation();
  const isOwner = useIsOwner();
  const [tab, setTab] = useState<'dues' | 'payments'>('dues');
  const { property, properties, isAll } = useSelectedProperty(true);
  const propertyId = isAll ? null : property?.id;
  const dues = useDues(propertyId);
  const { start, end } = monthBounds(todayIST());
  const payments = usePayments(start, end, propertyId);
  const total = (dues.data ?? []).reduce((s, d) => s + d.duesPaise, 0);
  const query = tab === 'dues' ? dues : payments;

  return (
    <Screen>
      <Header title={t('money.title')} />
      <PropertySwitcher properties={properties} selectedId={isAll ? null : property?.id ?? null} allowAll />
      <Choice
        options={[
          { value: 'dues' as const, label: t('moneyTab.dues') },
          { value: 'payments' as const, label: t('moneyTab.payments') },
        ]}
        value={tab}
        onChange={setTab}
      />
      {query.isLoading ? (
        <Loading />
      ) : query.error ? (
        <ErrorBanner message={errorMessage(t, query.error)} onRetry={() => query.refetch()} retryLabel={t('common.retry')} />
      ) : tab === 'dues' ? (
        (dues.data ?? []).length === 0 ? (
          <EmptyState icon={Wallet} title={t('moneyTab.noDues')} hint={t('moneyTab.noDuesHint')} />
        ) : (
          <>
            <Card className="mb-4 flex-row items-center">
              <View className="flex-1">
                <T className="text-xs text-ink-muted">{t('moneyTab.totalDue')}</T>
                <Num className="mt-1 text-[28px] text-notice">{formatINR(total)}</Num>
                <T className="text-[13px] text-ink-muted">{t('moneyTab.tenantsDue', { count: dues.data!.length })}</T>
              </View>
              <Button size="md" icon={BellRing} title={t('moneyTab.remindAll')} onPress={() => router.push('/remind')} />
            </Card>
            <ListGroup>
              {dues.data!.map((d, i) => (
                <DueItem key={d.stayId} d={d} last={i === dues.data!.length - 1} />
              ))}
            </ListGroup>
          </>
        )
      ) : (payments.data ?? []).length === 0 ? (
        <EmptyState icon={ReceiptText} title={t('moneyTab.noPayments')} />
      ) : (
        <>
          <T w="semibold" className="mb-2 ml-1 text-xs uppercase text-ink-muted" style={{ letterSpacing: 0.8 }}>
            {t('moneyTab.thisMonth')}
          </T>
          <ListGroup>
            {payments.data!.map((p, i) => (
              <PaymentItem key={p.id} p={p} last={i === payments.data!.length - 1} isOwner={isOwner} />
            ))}
          </ListGroup>
        </>
      )}
      <View className="h-2" />
    </Screen>
  );
}
