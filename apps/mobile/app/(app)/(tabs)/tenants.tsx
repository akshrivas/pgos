import { router } from 'expo-router';
import { Search, UserPlus, Users } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TextInput, View } from 'react-native';
import { useTenants } from '../../../src/features/queries';
import { TenantRowCard } from '../../../src/features/TenantRowCard';
import { errorMessage } from '../../../src/lib/errors';
import { Choice, colors, EmptyState, ErrorBanner, Header, IconButton, ListGroup, Loading, Screen } from '../../../src/ui';

const FILTERS = ['ALL', 'ACTIVE', 'NOTICE', 'PAST'] as const;

/** FR-3.9: search by name, phone or room; filter Active, Notice, Past. */
export default function Tenants() {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<(typeof FILTERS)[number]>('ALL');
  const list = useTenants(q, status);
  const rows = list.data ?? [];
  const isEmptyOrg = !q && status === 'ALL' && rows.length === 0;

  return (
    <Screen>
      <Header
        title={t('tenants.title')}
        right={<IconButton icon={UserPlus} tone="brand" label={t('tenant.add')} onPress={() => router.push('/tenant-new')} />}
      />
      {list.isLoading ? (
        <Loading />
      ) : list.error ? (
        <ErrorBanner message={errorMessage(t, list.error)} onRetry={() => list.refetch()} retryLabel={t('common.retry')} />
      ) : isEmptyOrg ? (
        <EmptyState icon={Users} tone="info" title={t('tenants.empty')} hint={t('collect.noTenantsHint')} action={t('tenants.emptyAction')} onAction={() => router.push('/tenant-new')} />
      ) : (
        <>
          <View className="mb-4 min-h-12 flex-row items-center rounded-xl border border-line-strong bg-surface px-3.5">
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
          <Choice variant="chips" options={FILTERS.map((f) => ({ value: f, label: t(`tenant.filters.${f}`) }))} value={status} onChange={setStatus} />
          {rows.length === 0 ? (
            <EmptyState icon={Search} tone="ink" title={t('tenant.empty')} />
          ) : (
            <ListGroup>
              {rows.map((row, i) => (
                <TenantRowCard key={row.id} row={row} last={i === rows.length - 1} />
              ))}
            </ListGroup>
          )}
        </>
      )}
    </Screen>
  );
}
