import { formatINR, parseRupees, USER_PAYMENT_METHODS, type UserPaymentMethod } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, CircleCheckBig, CloudOff, Copy, ExternalLink, MessageCircle, Search, Users } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, Pressable, TextInput, View } from 'react-native';
import { useDues, useProperties, useTenants } from '../../src/features/queries';
import { sendReceipt } from '../../src/features/remind';
import { api } from '../../src/lib/api';
import { enqueue, isOffline } from '../../src/lib/outbox';
import { errorMessage } from '../../src/lib/errors';
import type { PaymentCreated } from '../../src/lib/types';
import { uuid } from '../../src/lib/uuid';
import { useAuth } from '../../src/state/auth';
import { Avatar, Button, Card, Choice, colors, EmptyState, ErrorBanner, Field, IconTile, ListGroup, Loading, Num, Pill, Screen, Section, T, tap } from '../../src/ui';

interface Payer {
  stayId: string;
  tenantName: string;
  where: string;
  duesPaise: number;
  propertyId?: string;
}

/**
 * FR-5.1 Collect rent in 3 taps: pick tenant (from dues or search) → amount
 * pre-filled with the balance → method → Save. Then FR-5.5: send the
 * receipt on WhatsApp.
 */
export default function Collect() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const params = useLocalSearchParams<{ stayId?: string }>();
  const dues = useDues();
  const tenants = useTenants('', 'ALL');
  const properties = useProperties();
  const [q, setQ] = useState('');
  const [payer, setPayer] = useState<Payer | null>(null);
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState<'DUES' | 'DEPOSIT'>('DUES');
  const [method, setMethod] = useState<UserPaymentMethod>('UPI');
  const [reference, setReference] = useState('');
  const [result, setResult] = useState<PaymentCreated | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedOffline, setSavedOffline] = useState(false);
  // New key for every new payment; a retry of the same one reuses it (FSD §3).
  const key = useRef(uuid());

  const payers = useMemo(() => {
    const due: Payer[] = (dues.data ?? []).map((d) => ({
      stayId: d.stayId,
      tenantName: d.tenantName,
      where: [d.roomNumber && (d.bedLabel ? `${d.roomNumber}-${d.bedLabel}` : d.roomNumber), d.propertyName].filter(Boolean).join(' · '),
      duesPaise: d.duesPaise,
      propertyId: d.propertyId,
    }));
    const dueIds = new Set(due.map((d) => d.stayId));
    const others: Payer[] = (tenants.data ?? [])
      .filter((r) => r.stayId && (r.status === 'ACTIVE' || r.status === 'NOTICE') && !dueIds.has(r.stayId))
      .map((r) => ({ stayId: r.stayId!, tenantName: r.name, where: [r.roomNumber && (r.bedLabel ? `${r.roomNumber}-${r.bedLabel}` : r.roomNumber), r.propertyName].filter(Boolean).join(' · '), duesPaise: 0 }));
    return { due, others };
  }, [dues.data, tenants.data]);

  // Opened from a tenant profile: jump straight to the amount.
  useEffect(() => {
    if (!params.stayId || payer) return;
    const pre = [...payers.due, ...payers.others].find((p) => p.stayId === params.stayId);
    if (pre) {
      setPayer(pre);
      setAmount(pre.duesPaise > 0 ? String(pre.duesPaise / 100) : '');
    }
  }, [params.stayId, payer, payers]);

  const amountPaise = parseRupees(amount);
  const save = useMutation({
    mutationFn: async () => {
      const body = { stayId: payer!.stayId, amountPaise, method, purpose, reference: reference.trim() || undefined };
      try {
        return await api<PaymentCreated>('/payments', { method: 'POST', idempotencyKey: key.current, body });
      } catch (e) {
        // FSD §3 Offline: keep it on the phone with the same key; it syncs once when back online.
        if (!isOffline(e) || !orgId) throw e;
        enqueue({ key: key.current, orgId, kind: 'payment', path: '/payments', body, label: payer!.tenantName, amountPaise: amountPaise! });
        return null;
      }
    },
    onSuccess: async (res) => {
      key.current = uuid();
      if (!res) return setSavedOffline(true);
      setResult(res);
      await qc.invalidateQueries({ queryKey: ['org', orgId] });
    },
  });

  const choose = (p: Payer) => {
    tap();
    setPayer(p);
    setAmount(p.duesPaise > 0 ? String(p.duesPaise / 100) : '');
  };

  if (savedOffline && payer) {
    return (
      <Screen edges={['bottom']}>
        <Card className="mb-5 items-center py-8">
          <IconTile icon={CloudOff} tone="notice" size={64} />
          <T w="semibold" className="mt-4 text-[15px] text-ink-muted">
            {t('offline.savedTitle')}
          </T>
          <Num className="mt-1 text-[40px]" style={{ letterSpacing: -1.5 }}>
            {formatINR(amountPaise ?? 0)}
          </Num>
          <T w="medium" className="mt-1 text-sm">
            {payer.tenantName} · {t(`pay.methods.${method}`)}
          </T>
          <T className="mt-3 px-4 text-center text-[13px] leading-5 text-ink-muted">{t('offline.savedHint')}</T>
        </Card>
        <Button title={t('pay.done')} onPress={() => router.back()} />
      </Screen>
    );
  }

  // ── Step 3: saved ──
  if (result && payer) {
    const bal = result.balancePaise;
    return (
      <Screen edges={['bottom']}>
        <Card className="mb-5 items-center py-8">
          <IconTile icon={CircleCheckBig} tone="brand" size={64} />
          <T w="semibold" className="mt-4 text-[15px] text-ink-muted">
            {t('pay.saved')}
          </T>
          <Num className="mt-1 text-[40px]" style={{ letterSpacing: -1.5 }}>
            {formatINR(result.payment.amountPaise)}
          </Num>
          <T w="medium" className="mt-1 text-sm">
            {payer.tenantName} · {t(`pay.methods.${result.payment.method}`)}
          </T>
          <View className="mt-3 flex-row gap-2">
            <Pill tone="ink" caps={false} label={t('pay.receiptNo', { no: result.payment.receiptNo })} />
            {result.payment.purpose === 'DUES' ? (
              <Pill
                tone={bal > 0 ? 'notice' : 'occupied'}
                caps={false}
                label={bal > 0 ? t('pay.balanceAfter', { amount: formatINR(bal) }) : bal < 0 ? t('pay.advance', { amount: formatINR(-bal) }) : t('pay.settled')}
              />
            ) : null}
          </View>
        </Card>
        <Button variant="brand" icon={MessageCircle} title={t('pay.sendReceipt')} onPress={() => void sendReceipt(payer.stayId, result.whatsapp.url)} />
        {result.whatsappGuardian ? (
          <Button variant="secondary" icon={Users} title={t('pay.sendReceiptParent')} onPress={() => void sendReceipt(payer.stayId, result.whatsappGuardian!.url)} />
        ) : null}
        <Button variant="secondary" icon={ExternalLink} title={t('pay.viewReceipt')} onPress={() => Linking.openURL(result.receiptUrl)} />
        <Button variant="ghost" title={t('pay.done')} onPress={() => router.back()} />
      </Screen>
    );
  }

  // ── Step 2: amount and method ──
  if (payer) {
    const property = properties.data?.find((p) => p.id === payer.propertyId) ?? properties.data?.[0];
    return (
      <Screen edges={['bottom']}>
        {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
        <Pressable onPress={() => !params.stayId && setPayer(null)} className="mb-5">
          <Card className="flex-row items-center">
            <Avatar name={payer.tenantName} size={44} />
            <View className="ml-3 flex-1">
              <T w="semibold" className="text-[16px]">
                {payer.tenantName}
              </T>
              <T className="text-[13px] text-ink-muted">{payer.where}</T>
            </View>
            {payer.duesPaise > 0 ? <Pill tone="notice" caps={false} label={t('pay.dueNow', { amount: formatINR(payer.duesPaise) })} /> : null}
          </Card>
        </Pressable>

        <Choice
          options={[
            { value: 'DUES' as const, label: t('pay.purposeDUES') },
            { value: 'DEPOSIT' as const, label: t('pay.purposeDEPOSIT') },
          ]}
          value={purpose}
          onChange={setPurpose}
        />
        <Field label={t('pay.amount')} prefix="₹" keyboardType="number-pad" value={amount} onChangeText={setAmount} autoFocus={Platform.OS !== 'web'} style={{ fontFamily: 'Inter_700Bold', fontSize: 22 }} />
        <Choice label={t('pay.method')} options={USER_PAYMENT_METHODS.map((m) => ({ value: m, label: t(`pay.methods.${m}`) }))} value={method} onChange={setMethod} />
        {method === 'UPI' || method === 'BANK' ? <Field label={t('pay.reference')} value={reference} onChangeText={setReference} autoCapitalize="characters" /> : null}

        {method === 'UPI' && property?.upiId ? (
          <Card className="mb-5 flex-row items-center border-brand/20 bg-brand-soft">
            <View className="flex-1">
              <T w="semibold" className="text-sm text-brand-dark">
                {t('pay.upiTitle')}
              </T>
              <T w="bold" className="mt-0.5 text-[16px]">
                {property.upiId}
              </T>
              <T className="mt-1 text-xs text-ink-muted">{t('pay.upiHint')}</T>
            </View>
            <Pressable
              accessibilityLabel={copied ? t('pay.copied') : 'Copy'}
              onPress={async () => {
                await Clipboard.setStringAsync(property.upiId!);
                setCopied(true);
              }}
              className="ml-3 h-10 w-10 items-center justify-center rounded-full bg-surface"
            >
              {copied ? <Check size={18} color={colors.brand.DEFAULT} /> : <Copy size={18} color={colors.ink.DEFAULT} />}
            </Pressable>
          </Card>
        ) : null}

        <Button
          variant="brand"
          icon={Check}
          title={amountPaise ? `${t('pay.save')} · ${formatINR(amountPaise)}` : t('pay.save')}
          onPress={() => save.mutate()}
          loading={save.isPending}
          disabled={!amountPaise || amountPaise <= 0}
        />
      </Screen>
    );
  }

  // ── Step 1: who is paying ──
  const filter = (list: Payer[]) => (q.trim() ? list.filter((p) => `${p.tenantName} ${p.where}`.toLowerCase().includes(q.trim().toLowerCase())) : list);
  const due = filter(payers.due);
  const others = filter(payers.others);
  const loading = dues.isLoading || tenants.isLoading;
  const row = (p: Payer, i: number, list: Payer[]) => (
    <Pressable key={p.stayId} onPress={() => choose(p)} className="flex-row items-center px-4 active:bg-surface-sunken">
      <Avatar name={p.tenantName} size={40} />
      <View className={`ml-3 flex-1 flex-row items-center py-3.5 ${i === list.length - 1 ? '' : 'border-b border-line'}`}>
        <View className="flex-1">
          <T w="semibold" className="text-[15px]">
            {p.tenantName}
          </T>
          <T className="text-[13px] text-ink-muted">{p.where}</T>
        </View>
        {p.duesPaise > 0 ? (
          <Num w="semibold" className="text-[15px] text-notice">
            {formatINR(p.duesPaise)}
          </Num>
        ) : (
          <T className="text-[13px] text-ink-faint">{t('pay.nothingDue')}</T>
        )}
      </View>
    </Pressable>
  );

  return (
    <Screen edges={['bottom']}>
      <T w="bold" className="mb-4 text-[22px]" style={{ letterSpacing: -0.4 }}>
        {t('pay.whoPays')}
      </T>
      <View className="mb-5 min-h-12 flex-row items-center rounded-xl border border-line-strong bg-surface px-3.5">
        <Search size={18} color={colors.ink.faint} />
        <TextInput
          accessibilityLabel={t('tenant.search')}
          placeholder={t('tenant.search')}
          placeholderTextColor={colors.ink.faint}
          value={q}
          onChangeText={setQ}
          className="ml-2.5 flex-1 py-3 text-base text-ink"
          style={{ fontFamily: 'Inter_500Medium', outlineStyle: 'none' } as object}
        />
      </View>
      {loading ? (
        <Loading />
      ) : due.length + others.length === 0 ? (
        <EmptyState icon={Search} tone="ink" title={t('collect.noTenants')} hint={t('collect.noTenantsHint')} action={t('tenant.add')} onAction={() => router.replace('/tenant-new')} />
      ) : (
        <>
          {due.length ? (
            <Section title={t('pay.withDues')}>
              <ListGroup>{due.map((p, i) => row(p, i, due))}</ListGroup>
            </Section>
          ) : null}
          {others.length ? (
            <Section title={t('pay.others')}>
              <ListGroup>{others.map((p, i) => row(p, i, others))}</ListGroup>
            </Section>
          ) : null}
        </>
      )}
    </Screen>
  );
}
