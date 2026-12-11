import { formatINR } from '@pgos/shared';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { UserPlus, Users } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { messKey, messPath, type MessMemberRow } from '../../src/features/mess';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { Avatar, Button, Card, Choice, EmptyState, ErrorBanner, Field, Loading, Pill, Screen, T, tap } from '../../src/ui';

/** Members list (MS-1): plan, what they owe, meals left on a card. */
export default function MessMembersScreen() {
  const { t } = useTranslation();
  const { pid } = useLocalSearchParams<{ pid: string }>();
  const [status, setStatus] = useState<'active' | 'left'>('active');
  const [search, setSearch] = useState('');
  const q = useQuery({ queryKey: messKey(pid, 'members', status), queryFn: () => api<MessMemberRow[]>(messPath(pid, `/members?status=${status}`)) });
  const s = search.trim().toLowerCase();
  const list = (q.data ?? []).filter((m) => !s || m.name.toLowerCase().includes(s) || m.phone.includes(s) || m.address.toLowerCase().includes(s));

  return (
    <Screen edges={['bottom']}>
      <Button icon={UserPlus} title={t('mess.addMember')} onPress={() => router.push({ pathname: '/platform/mess-member-new', params: { pid } })} />
      <View className="h-3" />
      <Choice
        options={[
          { value: 'active' as const, label: t('mess.active') },
          { value: 'left' as const, label: t('mess.left') },
        ]}
        value={status}
        onChange={setStatus}
      />
      <Field label={t('mess.search')} value={search} onChangeText={setSearch} placeholder={t('mess.searchPlaceholder')} />
      {q.error ? <ErrorBanner message={errorMessage(t, q.error)} /> : null}
      {q.isLoading ? (
        <Loading />
      ) : list.length === 0 ? (
        <EmptyState icon={Users} title={status === 'active' ? t('mess.noMembers') : t('mess.noLeft')} hint={status === 'active' ? t('mess.noMembersHint') : undefined} />
      ) : (
        list.map((m) => (
          <Pressable
            key={m.id}
            accessibilityRole="button"
            onPress={() => {
              tap();
              router.push({ pathname: '/platform/mess-member', params: { pid, id: m.id } });
            }}
          >
            <Card className="mb-2.5 flex-row items-center">
              <Avatar name={m.name} size={42} />
              <View className="ml-3 flex-1">
                <T w="semibold" className="text-[15px]">
                  {m.name}
                </T>
                <T className="text-[12px] text-ink-muted" numberOfLines={1}>
                  {[m.plan.name, m.address].filter(Boolean).join(' · ')}
                </T>
              </View>
              <View className="items-end gap-1">
                {m.balancePaise > 0 ? <Pill tone="notice" caps={false} label={t('mess.owes', { amount: formatINR(m.balancePaise) })} /> : <Pill tone="occupied" caps={false} label={m.balancePaise < 0 ? t('mess.advance', { amount: formatINR(-m.balancePaise) }) : t('mess.paidUp')} />}
                {m.mealsLeft !== null ? <Pill tone={m.mealsLeft <= 3 ? 'notice' : 'ink'} caps={false} label={t('mess.mealsLeft', { count: m.mealsLeft })} /> : null}
              </View>
            </Card>
          </Pressable>
        ))
      )}
    </Screen>
  );
}
