import { Wallet } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { EmptyState, Header, Screen } from '../../../src/ui';

/** FR-5/6/7 money screens arrive in weeks 4–5. */
export default function Money() {
  const { t } = useTranslation();
  return (
    <Screen>
      <Header title={t('money.title')} />
      <EmptyState icon={Wallet} title={t('money.empty')} hint={t('money.emptyHint')} />
    </Screen>
  );
}
