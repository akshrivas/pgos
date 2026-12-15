import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Users } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useTenants } from '../../src/features/queries';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { Card, EmptyState, ErrorBanner, ListGroup, ListItem, Loading, Screen, Section, T } from '../../src/ui';

/** "Who referred them?": pick the current tenant (same PG) who brought this new tenant. */
export default function ReferralNew() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const { stayId, tenantId, propertyName, name } = useLocalSearchParams<{ stayId: string; tenantId: string; propertyName: string; name: string }>();
  const list = useTenants('', 'ALL');
  const save = useMutation({
    mutationFn: (referrerStayId: string) => api('/referrals', { method: 'POST', body: { referrerStayId, referredStayId: stayId } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['org', orgId, 'referrals'] });
      router.replace('/referrals');
    },
  });
  if (list.isLoading) return <Screen edges={['bottom']}><Loading /></Screen>;
  const people = (list.data ?? []).filter(
    (p) => p.id !== tenantId && p.stayId && (p.status === 'ACTIVE' || p.status === 'NOTICE') && p.propertyName === propertyName,
  );
  return (
    <Screen edges={['bottom']}>
      <Card className="mb-4">
        <T className="text-[14px] text-ink-soft">{t('referrals.pickHint', { name })}</T>
      </Card>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      {people.length === 0 ? (
        <EmptyState icon={Users} title={t('referrals.nobody')} />
      ) : (
        <Section title={propertyName}>
          <ListGroup>
            {people.map((p, i) => (
              <ListItem
                key={p.id}
                icon={Users}
                tone="ink"
                title={p.name}
                subtitle={p.roomNumber ? t('referrals.room', { room: p.roomNumber }) : undefined}
                onPress={() => !save.isPending && save.mutate(p.stayId!)}
                last={i === people.length - 1}
              />
            ))}
          </ListGroup>
        </Section>
      )}
    </Screen>
  );
}
