import { formatDisplayDate, formatINR, formatKg, type LaundryStatus } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Shirt, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, View } from 'react-native';
import { laundryKey, laundryPath, type LaundryOrderRow } from '../../src/features/laundry';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { Button, Card, Choice, EmptyState, ErrorBanner, Field, Loading, Num, Pill, Screen, T, tap } from '../../src/ui';

type Tab = 'RECEIVED' | 'READY' | 'DELIVERED';

/** Orders by stage (LD-3): wash → ready (WhatsApp the customer) → handed over. */
export default function LaundryOrdersScreen() {
  const { t, i18n } = useTranslation();
  const { pid, status: initial } = useLocalSearchParams<{ pid: string; status?: Tab }>();
  const [tab, setTab] = useState<Tab>(initial ?? 'RECEIVED');
  const [search, setSearch] = useState('');
  const qc = useQueryClient();
  const lang = i18n.language === 'hi' ? 'hi' : 'en';
  const q = useQuery({ queryKey: laundryKey(pid, 'orders', tab), queryFn: () => api<LaundryOrderRow[]>(laundryPath(pid, `/orders?status=${tab}`)) });
  const move = useMutation({
    mutationFn: (v: { id: string; status: LaundryStatus }) => api<{ whatsapp: string | null }>(laundryPath(pid, `/orders/${v.id}/status?lang=${lang}`), { method: 'PUT', body: { status: v.status } }),
    onSuccess: (r, v) => {
      void qc.invalidateQueries({ queryKey: ['laundry', pid] });
      if (v.status === 'READY' && r.whatsapp) void Linking.openURL(r.whatsapp);
    },
  });
  const s = search.trim().toLowerCase();
  const list = (q.data ?? []).filter((o) => !s || o.customer.name.toLowerCase().includes(s) || o.orderNo.includes(s) || o.customer.address.toLowerCase().includes(s));

  return (
    <Screen edges={['bottom']}>
      <Choice
        options={[
          { value: 'RECEIVED' as const, label: t('laundry.toWash') },
          { value: 'READY' as const, label: t('laundry.tabReady') },
          { value: 'DELIVERED' as const, label: t('laundry.tabDelivered') },
        ]}
        value={tab}
        onChange={setTab}
      />
      <T className="-mt-2 mb-3 text-[12px] leading-5 text-ink-muted">{t(`laundry.tabHint${tab}`)}</T>
      {(q.data?.length ?? 0) > 6 ? <Field label={t('mess.search')} value={search} onChangeText={setSearch} placeholder={t('laundry.searchOrder')} /> : null}
      {move.error ? <ErrorBanner message={errorMessage(t, move.error)} /> : null}
      {q.error ? <ErrorBanner message={errorMessage(t, q.error)} onRetry={() => void q.refetch()} /> : null}
      {q.isLoading ? (
        <Loading />
      ) : list.length === 0 ? (
        <EmptyState icon={Shirt} title={t(`laundry.empty${tab}`)} />
      ) : (
        list.map((o) => (
          <Card key={o.id} className="mb-3">
            <Pressable
              onPress={() => {
                tap();
                router.push({ pathname: '/platform/laundry-order', params: { pid, id: o.id } });
              }}
            >
              <View className="flex-row items-start">
                <View className="flex-1">
                  <T w="semibold" className="text-[16px]">
                    {o.orderNo} · {o.customer.name}
                  </T>
                  {o.customer.address ? (
                    <T className="text-[12px] text-ink-muted" numberOfLines={1}>
                      {o.customer.address}
                    </T>
                  ) : null}
                </View>
                {o.totalPaise === 0 && o.coveredGrams > 0 ? <Pill tone="brand" caps={false} label={t('laundry.onPlan')} /> : <Num className="text-[16px]">{formatINR(o.totalPaise)}</Num>}
              </View>
              <View className="mt-2 flex-row flex-wrap gap-2">
                {o.pieces ? <Pill tone="ink" caps={false} label={t('laundry.piecesPill', { count: o.pieces })} /> : null}
                {o.grams ? <Pill tone="ink" caps={false} label={formatKg(o.grams)} /> : null}
                {tab === 'RECEIVED' ? (
                  <Pill tone={o.late ? 'blocked' : 'brand'} caps={false} label={o.late ? t('laundry.lateSince', { date: formatDisplayDate(o.readyBy) }) : t('laundry.readyByShort', { date: formatDisplayDate(o.readyBy) })} />
                ) : null}
                {tab === 'DELIVERED' && o.deliveredAt ? <Pill tone="occupied" caps={false} label={t('laundry.givenOn', { date: formatDisplayDate(o.deliveredAt.slice(0, 10)) })} /> : null}
              </View>
            </Pressable>
            {tab === 'RECEIVED' ? (
              <View className="mt-3">
                <Button size="md" variant="brand" icon={Sparkles} title={t('laundry.markReady')} loading={move.isPending && move.variables?.id === o.id} onPress={() => move.mutate({ id: o.id, status: 'READY' })} />
              </View>
            ) : tab === 'READY' ? (
              <View className="mt-3 flex-row gap-2">
                <View className="flex-1">
                  <Button size="md" variant="secondary" title={t('laundry.tellShort')} onPress={() => move.mutate({ id: o.id, status: 'READY' })} />
                </View>
                <View className="flex-1">
                  <Button size="md" variant="brand" title={t('laundry.handedOver')} loading={move.isPending && move.variables?.id === o.id && move.variables.status === 'DELIVERED'} onPress={() => move.mutate({ id: o.id, status: 'DELIVERED' })} />
                </View>
              </View>
            ) : null}
          </Card>
        ))
      )}
    </Screen>
  );
}
