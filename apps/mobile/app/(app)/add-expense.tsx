import { EXPENSE_CATEGORIES, expenseNeedsApproval, formatINR, parseRupees, todayIST, USER_PAYMENT_METHODS, type ExpenseCategory, type UserPaymentMethod } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Check, CloudOff } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DateField } from '../../src/features/DateField';
import { PropertySwitcher } from '../../src/features/PropertySwitcher';
import { useSelectedProperty } from '../../src/features/queries';
import { api } from '../../src/lib/api';
import { enqueue, isOffline } from '../../src/lib/outbox';
import { errorMessage } from '../../src/lib/errors';
import { uuid } from '../../src/lib/uuid';
import { useAuth, useMembership } from '../../src/state/auth';
import { Button, Card, Choice, EmptyState, ErrorBanner, Field, Screen, T } from '../../src/ui';

/** FR-7.1 add an expense; FR-7.2 Managers above their limit need approval. */
export default function AddExpense() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const membership = useMembership();
  const { property, properties } = useSelectedProperty(false);
  const [category, setCategory] = useState<ExpenseCategory>('ELECTRICITY');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<UserPaymentMethod>('UPI');
  const [date, setDate] = useState(todayIST());
  const [note, setNote] = useState('');
  const key = useRef(uuid());
  const [savedOffline, setSavedOffline] = useState(false);
  const amountPaise = parseRupees(amount);
  // The membership in the session carries no limit; the server decides, the hint is for Managers only.
  const showLimitHint = membership?.role === 'MANAGER' && !!amountPaise && expenseNeedsApproval('MANAGER', amountPaise, null);

  const save = useMutation({
    mutationFn: async () => {
      const body = { propertyId: property!.id, category, amountPaise, spentOn: date, method, note: note.trim() || undefined };
      try {
        await api('/expenses', { method: 'POST', idempotencyKey: key.current, body });
        return true;
      } catch (e) {
        if (!isOffline(e) || !orgId) throw e;
        enqueue({ key: key.current, orgId, kind: 'expense', path: '/expenses', body, label: t(`expense.categories.${category}`), amountPaise: amountPaise! });
        return false;
      }
    },
    onSuccess: async (online) => {
      if (!online) return setSavedOffline(true);
      await qc.invalidateQueries({ queryKey: ['org', orgId] });
      router.back();
    },
  });

  if (savedOffline) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState icon={CloudOff} tone="notice" title={t('offline.savedTitle')} hint={t('offline.savedHint')} action={t('pay.done')} onAction={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <PropertySwitcher properties={properties} selectedId={property?.id ?? null} allowAll={false} />
      <Card className="mb-5">
        <Choice variant="chips" label={t('expense.category')} options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: t(`expense.categories.${c}`) }))} value={category} onChange={setCategory} />
        <Field label={t('expense.amount')} prefix="₹" keyboardType="number-pad" value={amount} onChangeText={setAmount} />
        <Choice label={t('expense.method')} options={USER_PAYMENT_METHODS.map((m) => ({ value: m, label: t(`pay.methods.${m}`) }))} value={method} onChange={setMethod} />
        <DateField label={t('expense.date')} value={date} onChange={setDate} />
        <Field label={t('expense.note')} value={note} onChangeText={setNote} placeholder={t('charge.notePlaceholder')} />
        {showLimitHint ? <T className="text-[13px] text-notice">{t('expense.overLimit')}</T> : null}
      </Card>
      <Button
        variant="brand"
        icon={Check}
        title={amountPaise ? `${t('expense.save')} · ${formatINR(amountPaise)}` : t('expense.save')}
        onPress={() => save.mutate()}
        loading={save.isPending}
        disabled={!amountPaise || amountPaise <= 0 || !property}
      />
    </Screen>
  );
}
