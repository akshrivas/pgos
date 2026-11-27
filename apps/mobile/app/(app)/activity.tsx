import { formatDisplayDate, formatINR, toISTDate } from '@pgos/shared';
import { useQuery } from '@tanstack/react-query';
import { BedDouble, Bot, IndianRupee, Receipt, Settings2, UserRound, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import type { ActivityRow } from '../../src/lib/types';
import { useAuth } from '../../src/state/auth';
import { Choice, EmptyState, ErrorBanner, IconTile, ListGroup, Loading, Num, Screen, T, type Tone } from '../../src/ui';

const FILTERS = { all: undefined, payments: 'payments', stays: 'stays', expenses: 'expenses', charges: 'charges' } as const;
const ICON: Record<string, { icon: LucideIcon; tone: Tone }> = {
  payments: { icon: IndianRupee, tone: 'brand' },
  charges: { icon: Receipt, tone: 'notice' },
  stays: { icon: BedDouble, tone: 'info' },
  expenses: { icon: Receipt, tone: 'ink' },
  tenants: { icon: UserRound, tone: 'info' },
};

/** FR-11.2 Activity: who did what, when; filter by type. */
export default function Activity() {
  const { t } = useTranslation();
  const orgId = useAuth((s) => s.currentOrgId);
  const [filter, setFilter] = useState<keyof typeof FILTERS>('all');
  const entity = FILTERS[filter];
  const q = useQuery({ queryKey: ['org', orgId, 'audit', filter], queryFn: () => api<ActivityRow[]>(`/audit${entity ? `?entity=${entity}` : ''}`) });

  return (
    <Screen edges={['bottom']}>
      <Choice variant="chips" options={(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((f) => ({ value: f, label: t(`activity.filters.${f}`) }))} value={filter} onChange={setFilter} />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorBanner message={errorMessage(t, q.error)} />
      ) : (q.data ?? []).length === 0 ? (
        <EmptyState icon={Settings2} tone="ink" title={t('activity.empty')} />
      ) : (
        <ListGroup>
          {q.data!.map((a, i) => {
            const meta = a.actorName ? (ICON[a.entity] ?? { icon: Settings2, tone: 'ink' as Tone }) : { icon: Bot, tone: 'ink' as Tone };
            const key = `activity.actions.${a.action.replace('.', '_')}`;
            const label = t(key) === key ? t('activity.actions.other') : t(key);
            const when = new Date(a.createdAt);
            return (
              <View key={a.id} className={`flex-row items-center px-4 py-3.5 ${i === q.data!.length - 1 ? '' : 'border-b border-line'}`}>
                <IconTile icon={meta.icon} tone={meta.tone} size={36} />
                <View className="ml-3 flex-1">
                  <T w="medium" className="text-[15px]">
                    {label}
                  </T>
                  <T className="text-[13px] text-ink-muted">
                    {a.actorName ?? t('activity.system')} · {formatDisplayDate(toISTDate(when))}, {when.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}
                  </T>
                </View>
                {a.amountPaise !== null ? (
                  <Num w="semibold" className="text-sm">
                    {formatINR(a.amountPaise)}
                  </Num>
                ) : null}
              </View>
            );
          })}
        </ListGroup>
      )}
    </Screen>
  );
}
