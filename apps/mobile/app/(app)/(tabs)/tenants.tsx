import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import { EmptyState, Screen, Title } from '../../../src/ui';

/** FR-3 tenants arrive in week 3; the tab exists so navigation is final from day one. */
export default function Tenants() {
  const { t } = useTranslation();
  return (
    <Screen>
      <Title>{t('tenants.title')}</Title>
      <EmptyState icon="people-outline" title={t('tenants.empty')} action={t('tenants.emptyAction')} onAction={() => Alert.alert(t('common.comingSoon'))} />
    </Screen>
  );
}
