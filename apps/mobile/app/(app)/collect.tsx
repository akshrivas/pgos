import { router } from 'expo-router';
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
    <Screen>
      <EmptyState
        icon="cash-outline"
        title={t('collect.noTenants')}
        hint={t('collect.noTenantsHint')}
        action={t('common.back')}
        onAction={() => router.back()}
      />
    </Screen>
  );
}
