import { formatINR, formatKg } from '@pgos/shared';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { UserPlus, Users } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { laundryKey, laundryPath, type LaundryCustomerRow } from '../../src/features/laundry';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { Avatar, Button, Card, EmptyState, ErrorBanner, Field, Loading, Pill, Screen, T, tap } from '../../src/ui';

/** Customers (LD-1): plan and kg left this month, what they owe. */
export default function LaundryCustomersScreen() {
  const { t } = useTranslation();
  const { pid } = useLocalSearchParams<{ pid: string }>();
  const [search, setSearch] = useState('');
  const q = useQuery({ queryKey: laundryKey(pid, 'customers'), queryFn: () => api<LaundryCustomerRow[]>(laundryPath(pid, '/customers')) });
  const s = search.trim().toLowerCase();
  const list = (q.data ?? []).filter((c) => !s || c.name.toLowerCase().includes(s) || c.phone.includes(s) || c.address.toLowerCase().includes(s));

  return (
    <Screen edges={['bottom']}>
      <Button icon={UserPlus} title={t('laundry.newCustomer')} onPress={() => router.push({ pathname: '/platform/laundry-customer-new', params: { pid } })} />
      <View className="h-3" />
      <Field label={t('mess.search')} value={search} onChangeText={setSearch} placeholder={t('laundry.searchPlaceholder')} />
      {q.error ? <ErrorBanner message={errorMessage(t, q.error)} /> : null}
      {q.isLoading ? (
        <Loading />
      ) : list.length === 0 ? (
        <EmptyState icon={Users} title={t('laundry.noCustomers')} hint={t('laundry.noCustomersHint')} />
      ) : (
        list.map((c) => (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            onPress={() => {
              tap();
              router.push({ pathname: '/platform/laundry-customer', params: { pid, id: c.id } });
            }}
          >
            <Card className="mb-2.5 flex-row items-center">
              <Avatar name={c.name} size={42} />
              <View className="ml-3 flex-1">
                <T w="semibold" className="text-[15px]">
                  {c.name}
                </T>
                <T className="text-[12px] text-ink-muted" numberOfLines={1}>
                  {[c.onPlan && c.plan ? c.plan.name : t('laundry.payPerOrder'), c.address].filter(Boolean).join(' · ')}
                </T>
              </View>
              <View className="items-end gap-1">
                {c.balancePaise > 0 ? (
                  <Pill tone="notice" caps={false} label={t('mess.owes', { amount: formatINR(c.balancePaise) })} />
                ) : c.balancePaise < 0 ? (
                  <Pill tone="occupied" caps={false} label={t('mess.advance', { amount: formatINR(-c.balancePaise) })} />
                ) : null}
                {c.onPlan && c.quotaLeftGrams !== null ? <Pill tone="brand" caps={false} label={t('laundry.kgLeft', { kg: formatKg(c.quotaLeftGrams) })} /> : null}
                {c.openOrders ? <Pill tone="ink" caps={false} label={t('laundry.openOrders', { count: c.openOrders })} /> : null}
              </View>
            </Card>
          </Pressable>
        ))
      )}
    </Screen>
  );
}
