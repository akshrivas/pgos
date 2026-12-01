import { router } from 'expo-router';
import { Building2, Plus } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useProperties } from '../../src/features/queries';
import { errorMessage } from '../../src/lib/errors';
import { Button, ErrorBanner, ListGroup, ListItem, Loading, Pill, Screen } from '../../src/ui';

/** FR-2.1 properties (Owner). */
export default function Properties() {
  const { t } = useTranslation();
  const q = useProperties();
  return (
    <Screen edges={['bottom']}>
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorBanner message={errorMessage(t, q.error)} />
      ) : (
        <ListGroup>
          {(q.data ?? []).map((p, i, all) => (
            <ListItem
              key={p.id}
              icon={Building2}
              tone={p.status === 'ACTIVE' ? 'brand' : 'ink'}
              title={p.name}
              subtitle={[p.city, `${p.receiptPrefix}-000001`].filter(Boolean).join(' · ')}
              right={p.status === 'ACTIVE' ? undefined : <Pill tone="vacant" label={t('property.inactive')} />}
              onPress={() => router.push({ pathname: '/property-edit', params: { id: p.id } })}
              last={i === all.length - 1}
            />
          ))}
        </ListGroup>
      )}
      <Button variant="secondary" icon={Plus} title={t('property.add')} onPress={() => router.push('/property-edit')} />
    </Screen>
  );
}
