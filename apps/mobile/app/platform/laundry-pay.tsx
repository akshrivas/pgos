import { formatINR, todayIST, USER_PAYMENT_METHODS, type UserPaymentMethod } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { CircleCheckBig, MessageCircle, Users } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, View } from 'react-native';
import { DateField } from '../../src/features/DateField';
import { laundryKey, laundryPath, type LaundryCustomerRow } from '../../src/features/laundry';
import { rupeesToPaise, type MessPaid } from '../../src/features/mess';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { uuid } from '../../src/lib/uuid';
import { Avatar, Button, Card, Choice, ErrorBanner, Field, IconTile, Loading, Num, Pill, Screen, T, tap } from '../../src/ui';

/** Record a laundry payment (LD-5) and send the receipt on WhatsApp. */
export default function LaundryPayScreen() {
  const { t, i18n } = useTranslation();
  const { pid, customerId } = useLocalSearchParams<{ pid: string; customerId?: string }>();
  const qc = useQueryClient();
  const members = useQuery({ queryKey: laundryKey(pid, 'customers'), queryFn: () => api<LaundryCustomerRow[]>(laundryPath(pid, '/customers')) });
  const [picked, setPicked] = useState<string | null>(customerId ?? null);
  const [search, setSearch] = useState('');
  const [amount, setAmount] = useState<string | null>(null);
  const [method, setMethod] = useState<UserPaymentMethod>('UPI');
  const [paidOn, setPaidOn] = useState(todayIST());
  const idem = useMemo(() => uuid(), []);
  const member = members.data?.find((m) => m.id === picked);
  const value = amount ?? (member && member.balancePaise > 0 ? String(member.balancePaise / 100) : '');
  const paise = rupeesToPaise(value);

  const save = useMutation({
    mutationFn: () => api<MessPaid>(laundryPath(pid, `/payments?lang=${i18n.language === 'hi' ? 'hi' : 'en'}`), { method: 'POST', idempotencyKey: idem, body: { customerId: member!.id, amountPaise: paise, method, paidOn } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['laundry', pid] }),
  });

  if (members.isLoading) return <Loading />;

  if (save.data && member) {
    const r = save.data;
    return (
      <Screen edges={['bottom']}>
        <Card className="mb-5 items-center py-8">
          <IconTile icon={CircleCheckBig} tone="brand" size={64} />
          <T w="semibold" className="mt-4 text-[15px] text-ink-muted">
            {t('pay.saved')}
          </T>
          <Num className="mt-1 text-[40px]" style={{ letterSpacing: -1.5 }}>
            {formatINR(paise ?? 0)}
          </Num>
          <T w="medium" className="mt-1 text-sm">
            {member.name} · {t(`pay.methods.${method}`)}
          </T>
          <View className="mt-3 flex-row gap-2">
            <Pill tone="ink" caps={false} label={t('pay.receiptNo', { no: r.receiptNo })} />
            <Pill tone={r.balancePaise > 0 ? 'notice' : 'occupied'} caps={false} label={r.balancePaise > 0 ? t('pay.balanceAfter', { amount: formatINR(r.balancePaise) }) : r.balancePaise < 0 ? t('pay.advance', { amount: formatINR(-r.balancePaise) }) : t('pay.settled')} />
          </View>
        </Card>
        <Button variant="brand" icon={MessageCircle} title={t('pay.sendReceipt')} onPress={() => void Linking.openURL(r.whatsapp)} />
        {r.whatsappGuardian ? <Button variant="secondary" icon={Users} title={t('pay.sendReceiptParent')} onPress={() => void Linking.openURL(r.whatsappGuardian!)} /> : null}
        <Button variant="ghost" title={t('pay.done')} onPress={() => router.back()} />
      </Screen>
    );
  }

  if (!member) {
    const s = search.trim().toLowerCase();
    const list = (members.data ?? []).filter((m) => !s || m.name.toLowerCase().includes(s)).sort((a, b) => b.balancePaise - a.balancePaise);
    return (
      <Screen edges={['bottom']}>
        <Field label={t('mess.whoPaid')} value={search} onChangeText={setSearch} placeholder={t('mess.searchPlaceholder')} />
        {list.map((m) => (
          <Pressable
            key={m.id}
            onPress={() => {
              tap();
              setPicked(m.id);
            }}
          >
            <Card className="mb-2 flex-row items-center">
              <Avatar name={m.name} size={40} />
              <View className="ml-3 flex-1">
                <T w="semibold">{m.name}</T>
                <T className="text-[12px] text-ink-muted">{m.address || m.phone}</T>
              </View>
              {m.balancePaise > 0 ? <Pill tone="notice" caps={false} label={t('mess.owes', { amount: formatINR(m.balancePaise) })} /> : null}
            </Card>
          </Pressable>
        ))}
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <Pressable onPress={() => !customerId && setPicked(null)} className="mb-4">
        <Card className="flex-row items-center">
          <Avatar name={member.name} size={44} />
          <View className="ml-3 flex-1">
            <T w="semibold" className="text-[16px]">
              {member.name}
            </T>
            <T className="text-[13px] text-ink-muted">{member.address || member.phone}</T>
          </View>
          {member.balancePaise > 0 ? <Pill tone="notice" caps={false} label={t('mess.owes', { amount: formatINR(member.balancePaise) })} /> : null}
        </Card>
      </Pressable>
      <Field label={t('pay.amount')} value={value} onChangeText={setAmount} keyboardType="number-pad" prefix="₹" />
      <Choice label={t('pay.method')} options={USER_PAYMENT_METHODS.map((m) => ({ value: m, label: t(`pay.methods.${m}`) }))} value={method} onChange={setMethod} />
      <DateField label={t('mess.paidOn')} value={paidOn} onChange={setPaidOn} />
      <Button title={paise ? t('mess.savePayment', { amount: formatINR(paise) }) : t('mess.savePaymentEmpty')} disabled={!paise} loading={save.isPending} onPress={() => save.mutate()} />
    </Screen>
  );
}
