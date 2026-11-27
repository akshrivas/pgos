import { useTranslation } from 'react-i18next';
import { EmptyState, Screen, Title } from '../../../src/ui';

/** FR-5/6/7 money screens arrive in weeks 4–5. */
export default function Money() {
  const { t } = useTranslation();
  return (
    <Screen>
      <Title>{t('money.title')}</Title>
      <EmptyState icon="wallet-outline" title={t('money.empty')} hint={t('money.emptyHint')} />
    </Screen>
  );
}
