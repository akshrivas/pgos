import { addDays, formatDisplayDate, formatINR, formatKg, kgToGrams, laundryDefaultReadyBy, priceLaundryOrder, todayIST } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { CircleCheckBig, MessageCircle, Minus, Plus, UserPlus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, TextInput, View } from 'react-native';
import { laundryKey, laundryPath, type LaundryCreated, type LaundryCustomerRow, type LaundryServiceRow } from '../../src/features/laundry';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { uuid } from '../../src/lib/uuid';
import { Avatar, Button, Card, Choice, colors, ErrorBanner, Field, IconTile, Loading, Num, Pill, Screen, Section, T, tap } from '../../src/ui';

/** Take in clothes (LD-2): who, how many kg / pieces of each service, ready by when. Sends the slip on WhatsApp. */
export default function LaundryOrderNewScreen() {
  const { t, i18n } = useTranslation();
  const { pid, customerId } = useLocalSearchParams<{ pid: string; customerId?: string }>();
  const qc = useQueryClient();
  const customers = useQuery({ queryKey: laundryKey(pid, 'customers'), queryFn: () => api<LaundryCustomerRow[]>(laundryPath(pid, '/customers')) });
  const services = useQuery({ queryKey: laundryKey(pid, 'services'), queryFn: () => api<LaundryServiceRow[]>(laundryPath(pid, '/services')) });
  const [picked, setPicked] = useState<string | null>(customerId ?? null);
  const [search, setSearch] = useState('');
  const [qty, setQty] = useState<Record<string, string>>({});
  const [pieces, setPieces] = useState('');
  const [readyBy, setReadyBy] = useState(laundryDefaultReadyBy(todayIST()));
  const [note, setNote] = useState('');
  const idem = useMemo(() => uuid(), []);

  const customer = customers.data?.find((c) => c.id === picked);
  const active = (services.data ?? []).filter((s) => s.active);
  const items = active
    .map((s) => ({ s, q: s.unit === 'KG' ? kgToGrams(qty[s.id] ?? '') : Number((qty[s.id] ?? '').replace(/\D/g, '')) || null }))
    .filter((x): x is { s: LaundryServiceRow; q: number } => !!x.q);
  const quota = customer?.onPlan ? (customer.quotaLeftGrams ?? 0) : 0;
  const priced = priceLaundryOrder(items.map(({ s, q }) => ({ serviceId: s.id, name: s.name, unit: s.unit, ratePaise: s.pricePaise, qty: q })), quota);

  const save = useMutation({
    mutationFn: () =>
      api<LaundryCreated>(laundryPath(pid, `/orders?lang=${i18n.language === 'hi' ? 'hi' : 'en'}`), {
        method: 'POST',
        idempotencyKey: idem,
        body: { customerId: customer!.id, items: items.map(({ s, q }) => ({ serviceId: s.id, qty: q })), pieces: Number(pieces.replace(/\D/g, '')) || 0, readyBy, note },
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['laundry', pid] }),
  });

  if (customers.isLoading || services.isLoading) return <Loading />;

  if (save.data && customer) {
    const r = save.data;
    return (
      <Screen edges={['bottom']}>
        <Card className="mb-5 items-center py-8">
          <IconTile icon={CircleCheckBig} tone="brand" size={64} />
          <T w="semibold" className="mt-4 text-[15px] text-ink-muted">
            {t('laundry.orderSaved', { no: r.orderNo })}
          </T>
          <Num className="mt-1 text-[40px]" style={{ letterSpacing: -1.5 }}>
            {formatINR(r.totalPaise)}
          </Num>
          <T w="medium" className="mt-1 text-sm">
            {customer.name} · {t('laundry.readyByShort', { date: formatDisplayDate(readyBy) })}
          </T>
          {r.coveredGrams ? (
            <View className="mt-3">
              <Pill tone="brand" caps={false} label={t('laundry.onPlanKg', { kg: formatKg(r.coveredGrams) })} />
            </View>
          ) : null}
        </Card>
        {r.whatsapp ? <Button variant="brand" icon={MessageCircle} title={t('laundry.sendSlip')} onPress={() => void Linking.openURL(r.whatsapp!)} /> : null}
        <Button variant="secondary" title={t('laundry.anotherOrder')} onPress={() => router.replace({ pathname: '/platform/laundry-order-new', params: { pid } })} />
        <Button variant="ghost" title={t('pay.done')} onPress={() => router.back()} />
      </Screen>
    );
  }

  if (!customer) {
    const s = search.trim().toLowerCase();
    const list = (customers.data ?? []).filter((c) => !s || c.name.toLowerCase().includes(s) || c.phone.includes(s) || c.address.toLowerCase().includes(s));
    return (
      <Screen edges={['bottom']}>
        <Button icon={UserPlus} variant="secondary" title={t('laundry.newCustomer')} onPress={() => router.push({ pathname: '/platform/laundry-customer-new', params: { pid, then: 'order' } })} />
        <View className="h-2" />
        <Field label={t('laundry.whose')} value={search} onChangeText={setSearch} placeholder={t('laundry.searchPlaceholder')} />
        {list.map((c) => (
          <Pressable
            key={c.id}
            onPress={() => {
              tap();
              setPicked(c.id);
            }}
          >
            <Card className="mb-2 flex-row items-center">
              <Avatar name={c.name} size={40} />
              <View className="ml-3 flex-1">
                <T w="semibold">{c.name}</T>
                <T className="text-[12px] text-ink-muted" numberOfLines={1}>
                  {[c.address, c.onPlan && c.plan ? c.plan.name : ''].filter(Boolean).join(' · ') || c.phone}
                </T>
              </View>
              {c.onPlan && c.quotaLeftGrams !== null ? <Pill tone="brand" caps={false} label={t('laundry.kgLeft', { kg: formatKg(c.quotaLeftGrams) })} /> : null}
            </Card>
          </Pressable>
        ))}
      </Screen>
    );
  }

  const step = (id: string, d: number) => setQty((x) => ({ ...x, [id]: String(Math.max(0, (Number(x[id]) || 0) + d) || '') }));

  return (
    <Screen edges={['bottom']}>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <Pressable onPress={() => !customerId && setPicked(null)} className="mb-4">
        <Card className="flex-row items-center">
          <Avatar name={customer.name} size={44} />
          <View className="ml-3 flex-1">
            <T w="semibold" className="text-[16px]">
              {customer.name}
            </T>
            <T className="text-[13px] text-ink-muted" numberOfLines={1}>
              {customer.address || customer.phone}
            </T>
          </View>
          {customer.onPlan && customer.quotaLeftGrams !== null ? <Pill tone="brand" caps={false} label={t('laundry.kgLeft', { kg: formatKg(customer.quotaLeftGrams) })} /> : null}
        </Card>
      </Pressable>

      <Section title={t('laundry.whatToDo')}>
        {active.map((s) => {
          const line = priced.lines.find((l) => l.serviceId === s.id);
          return (
            <Card key={s.id} className="mb-2">
              <View className="flex-row items-center">
                <View className="flex-1">
                  <T w="semibold" className="text-[15px]">
                    {s.name}
                  </T>
                  <T className="text-[12px] text-ink-muted">
                    {formatINR(s.pricePaise)} / {t(`laundry.unit${s.unit}`)}
                    {line ? ` · ${line.coveredQty ? t('laundry.lineCovered', { kg: formatKg(line.coveredQty), amount: formatINR(line.amountPaise) }) : formatINR(line.amountPaise)}` : ''}
                  </T>
                </View>
                {s.unit === 'PIECE' ? (
                  <View className="flex-row items-center">
                    <Pressable accessibilityLabel="−" onPress={() => step(s.id, -1)} className="h-10 w-10 items-center justify-center rounded-full bg-surface-sunken">
                      <Minus size={18} color={colors.ink.DEFAULT} />
                    </Pressable>
                    <T w="bold" className="w-10 text-center text-[17px]">
                      {qty[s.id] || '0'}
                    </T>
                    <Pressable accessibilityLabel="+" onPress={() => step(s.id, 1)} className="h-10 w-10 items-center justify-center rounded-full bg-brand-soft">
                      <Plus size={18} color={colors.brand.DEFAULT} />
                    </Pressable>
                  </View>
                ) : (
                  <View className="w-28 flex-row items-center rounded-xl border border-line-strong bg-surface px-3">
                    <TextInput
                      accessibilityLabel={s.name}
                      value={qty[s.id] ?? ''}
                      onChangeText={(v) => setQty((x) => ({ ...x, [s.id]: v }))}
                      keyboardType="decimal-pad"
                      placeholder="0"
                      className="h-11 flex-1 text-[17px] text-ink"
                      style={{ fontFamily: 'Inter_600SemiBold' }}
                    />
                    <T className="text-ink-muted">kg</T>
                  </View>
                )}
              </View>
            </Card>
          );
        })}
      </Section>

      <Field label={t('laundry.piecesLabel')} value={pieces} onChangeText={setPieces} keyboardType="number-pad" placeholder="0" hint={t('laundry.piecesHint')} />
      <Choice
        variant="chips"
        label={t('laundry.readyBy')}
        options={[0, 1, 2, 3, 4, 5].map((d) => {
          const day = addDays(todayIST(), d);
          return { value: day, label: d === 0 ? t('mess.today') : d === 1 ? t('mess.tomorrow') : formatDisplayDate(day).replace(/ \d{4}$/, '') };
        })}
        value={readyBy}
        onChange={setReadyBy}
      />
      <Field label={t('laundry.note')} value={note} onChangeText={setNote} placeholder={t('laundry.notePlaceholder')} />

      <Card className="mb-3 flex-row items-center">
        <View className="flex-1">
          <T w="medium" className="text-[13px] text-ink-muted">
            {t('laundry.total')}
          </T>
          {priced.coveredGrams ? <T className="text-[12px] text-brand">{t('laundry.onPlanKg', { kg: formatKg(priced.coveredGrams) })}</T> : null}
        </View>
        <Num className="text-[26px]">{formatINR(priced.totalPaise)}</Num>
      </Card>
      <Button title={t('laundry.saveOrder')} disabled={items.length === 0} loading={save.isPending} onPress={() => save.mutate()} />
    </Screen>
  );
}
