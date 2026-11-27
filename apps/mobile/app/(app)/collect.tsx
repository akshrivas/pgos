import { router } from 'expo-router';
import { IndianRupee } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { EmptyState, Screen } from '../../src/ui';

/**
 * FR-5.1 Collect rent (tenant → amount → method → save). The 3-tap flow is
 * built with payments in week 4; until a tenant is checked in there is
 * nothing to collect.
 */
export default function Collect() {
  const { t } = useTranslation();
  return (
    <Screen edges={[]}>
      <EmptyState
        icon={IndianRupee}
        title={t('collect.noTenants')}
        hint={t('collect.noTenantsHint')}
        action={t('common.back')}
        onAction={() => router.back()}
      />
    </Screen>
  );
}
