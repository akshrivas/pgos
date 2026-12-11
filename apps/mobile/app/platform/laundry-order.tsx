import { formatDisplayDate, formatINR, formatKg, type LaundryStatus } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, MessageCircle, Undo2, XCircle } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, View } from 'react-native';
import { laundryKey, laundryPath, type LaundryOrderRow } from '../../src/features/laundry';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { Button, Card, colors, ErrorBanner, Field, Loading, Num, Pill, Screen, Section, T } from '../../src/ui';

const STEPS: LaundryStatus[] = ['RECEIVED', 'READY', 'DELIVERED'];

/** One order (LD-2, LD-3): what was handed over, price, stage, WhatsApp, cancel with a reason. */
export default function LaundryOrderScreen() {
  const { t, i18n } = useTranslation();
  const { pid, id } = useLocalSearchParams<{ pid: string; id: string }>();
  const lang = i18n.language === 'hi' ? 'hi' : 'en';
  const qc = useQueryClient();
  const q = useQuery({ queryKey: laundryKey(pid, 'order', id, lang), queryFn: () => api<LaundryOrderRow>(laundryPath(pid, `/orders/${id}?lang=${lang}`)) });
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const done = () => qc.invalidateQueries({ queryKey: ['laundry', pid] });
  const move = useMutation({
    mutationFn: (status: LaundryStatus) => api<{ whatsapp: string | null }>(laundryPath(pid, `/orders/${id}/status?lang=${lang}`), { method: 'PUT', body: { status } }),
    onSuccess: (r, status) => {
      void done();
      if (status === 'READY' && r.whatsapp) void Linking.openURL(r.whatsapp);
    },
  });
  const cancel = useMutation({ mutationFn: () => api(laundryPath(pid, `/orders/${id}/cancel`), { method: 'POST', body: { reason } }), onSuccess: () => void done() });

  const o = q.data;
  if (!o) return q.error ? <ErrorBanner message={errorMessage(t, q.error)} /> : <Loading />;
  const at = STEPS.indexOf(o.status);
  const err = move.error ?? cancel.error;

  return (
    <Screen edges={['bottom']}>
      {err ? <ErrorBanner message={errorMessage(t, err)} /> : null}
      <Card className="mb-4">
        <View className="flex-row items-start">
          <View className="flex-1">
            <T w="bold" className="text-[22px]">
              {o.orderNo}
            </T>
            <Pressable onPress={() => router.push({ pathname: '/platform/laundry-customer', params: { pid, id: o.customer.id } })}>
              <T w="semibold" className="text-[15px] text-brand">
                {o.customer.name}
              </T>
            </Pressable>
            {o.customer.address ? <T className="text-[12px] text-ink-muted">{o.customer.address}</T> : null}
          </View>
          {o.totalPaise === 0 && o.coveredGrams > 0 ? <Pill tone="brand" caps={false} label={t('laundry.onPlan')} /> : <Num className="text-[24px]">{formatINR(o.totalPaise)}</Num>}
        </View>
        {o.status === 'CANCELLED' ? (
          <View className="mt-3">
            <Pill tone="blocked" caps={false} label={t('laundry.cancelled', { reason: o.cancelReason })} />
          </View>
        ) : (
          <View className="mt-4 flex-row items-center">
            {STEPS.map((s, i) => (
              <View key={s} className="flex-1 flex-row items-center">
                <View className={`h-7 w-7 items-center justify-center rounded-full ${i <= at ? 'bg-brand' : 'bg-surface-sunken'}`}>
                  {i <= at ? <Check size={15} color="#fff" /> : <T className="text-[12px] text-ink-muted">{i + 1}</T>}
                </View>
                <T w={i === at ? 'semibold' : 'regular'} className={`ml-1.5 text-[12px] ${i <= at ? 'text-ink' : 'text-ink-muted'}`}>
                  {t(`laundry.step${s}`)}
                </T>
              </View>
            ))}
          </View>
        )}
      </Card>

      {o.status === 'RECEIVED' ? <Button variant="brand" title={t('laundry.markReady')} loading={move.isPending} onPress={() => move.mutate('READY')} /> : null}
      {o.status === 'READY' ? <Button variant="brand" title={t('laundry.handedOver')} loading={move.isPending} onPress={() => move.mutate('DELIVERED')} /> : null}
      {o.whatsapp ? <Button variant="secondary" icon={MessageCircle} title={o.status === 'RECEIVED' ? t('laundry.sendSlip') : t('laundry.tell')} onPress={() => void Linking.openURL(o.whatsapp!)} /> : null}

      <Section title={t('laundry.items')}>
        <Card>
          {o.lines.map((l) => (
            <View key={l.serviceId} className="mb-2 flex-row">
              <View className="flex-1">
                <T w="medium">{l.name}</T>
                <T className="text-[12px] text-ink-muted">
                  {l.unit === 'KG' ? formatKg(l.qty) : t('laundry.piecesPill', { count: l.qty })} × {formatINR(l.ratePaise)}
                  {l.coveredQty ? ` · ${t('laundry.onPlanKg', { kg: formatKg(l.coveredQty) })}` : ''}
                </T>
              </View>
              <Num>{formatINR(l.amountPaise)}</Num>
            </View>
          ))}
          <View className="mt-1 border-t pt-2" style={{ borderColor: colors.line.DEFAULT }}>
            <T className="text-[13px] text-ink-soft">{t('laundry.handedLine', { count: o.pieces, date: formatDisplayDate(o.receivedOn) })}</T>
            <T className="text-[13px] text-ink-soft">{t('laundry.readyByShort', { date: formatDisplayDate(o.readyBy) })}</T>
            {o.note ? <T className="mt-1 text-[13px] text-ink-soft">{o.note}</T> : null}
          </View>
        </Card>
      </Section>

      {o.status === 'READY' || o.status === 'DELIVERED' ? (
        <Button variant="ghost" icon={Undo2} title={t('laundry.stepBack')} onPress={() => move.mutate(STEPS[at - 1]!)} />
      ) : null}
      {o.status !== 'CANCELLED' ? (
        cancelling ? (
          <Card className="mt-2">
            <Field label={t('laundry.cancelReason')} value={reason} onChangeText={setReason} hint={t('laundry.cancelHint')} />
            <Button variant="danger" title={t('laundry.cancelOrder')} disabled={reason.trim().length < 3} loading={cancel.isPending} onPress={() => cancel.mutate()} />
          </Card>
        ) : (
          <Button variant="ghost" icon={XCircle} title={t('laundry.cancelOrder')} onPress={() => setCancelling(true)} />
        )
      ) : null}
    </Screen>
  );
}
