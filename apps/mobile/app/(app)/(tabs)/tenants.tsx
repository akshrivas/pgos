import { Users } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import { EmptyState, Header, Screen } from '../../../src/ui';

/** FR-3 tenants arrive in week 3; the tab exists so navigation is final from day one. */
export default function Tenants() {
  const { t } = useTranslation();
  return (
    <Screen>
      <Header title={t('tenants.title')} />
      <EmptyState icon={Users} tone="info" title={t('tenants.empty')} hint={t('collect.noTenantsHint')} action={t('tenants.emptyAction')} onAction={() => Alert.alert(t('common.comingSoon'))} />
    </Screen>
  );
}
