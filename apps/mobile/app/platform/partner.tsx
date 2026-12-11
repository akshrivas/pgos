import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { hasLaundryManager, hasMessManager } from '@pgos/shared';
import { Building2, Inbox, LogOut, Pencil, Store, UtensilsCrossed, WashingMachine } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { REVIEW_TONE, type PartnerFull } from '../../src/features/platform';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { Button, Card, EmptyState, ErrorBanner, Header, IconTile, Loading, Pill, Screen, T } from '../../src/ui';
import { priceText } from '../../src/features/partner-format';
import { prettyPhone } from '../../src/lib/phone';

/** A partner's home: their businesses, review status, enquiries, and editing. */
export default function PartnerHome() {
  const { t } = useTranslation();
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const startOnboarding = useAuth((s) => s.startOnboarding);
  const q = useQuery({ queryKey: ['platform', 'mine'], queryFn: () => api<PartnerFull[]>('/partner') });

  return (
    <Screen>
      <Header title={t('partner.homeTitle')} subtitle={prettyPhone(user?.phone)} />
      {q.error ? <ErrorBanner message={errorMessage(t, q.error)} /> : null}
      {q.isLoading ? (
        <Loading />
      ) : (q.data ?? []).length === 0 ? (
        <EmptyState icon={Store} title={t('partner.none')} hint={t('partner.noneHint')} />
      ) : (
        q.data!.map((p) => {
          const price = priceText(t, p.priceFromPaise, p.priceUnit);
          return (
            <Card key={p.id} className="mb-4">
              <View className="flex-row items-center">
                <IconTile icon={Store} tone="brand" size={40} />
                <View className="ml-3 flex-1">
                  <T w="semibold" className="text-[16px]">
                    {p.businessName}
                  </T>
                  <T className="text-[13px] text-ink-muted">
                    {t(`partner.category.${p.category}`)} · {[p.locality, p.city].filter(Boolean).join(', ')}
                  </T>
                </View>
                <Pill tone={REVIEW_TONE[p.status]} label={t(`partner.status.${p.status}`)} />
              </View>
              <T className="mt-3 text-[13px] text-ink-soft">{t(`partner.statusHint.${p.status}`)}</T>
              {p.reviewNote && (p.status === 'REJECTED' || p.status === 'SUSPENDED') ? (
                <View className="mt-2 rounded-xl bg-notice-bg p-3">
                  <T w="medium" className="text-[13px] text-notice">
                    {t('partner.teamNote', { note: p.reviewNote })}
                  </T>
                </View>
              ) : null}
              <View className="mt-3 flex-row flex-wrap gap-2">
                {price ? <Pill tone="ink" caps={false} label={price} /> : null}
                <Pill tone={p.available ? 'occupied' : 'notice'} caps={false} label={p.available ? t('partner.available') : t('partner.full')} />
                {p.verified ? <Pill tone="brand" caps={false} label={t('admin.verified')} /> : null}
              </View>
              <View className="mt-4 flex-row gap-2">
                <View className="flex-1">
                  <Button size="md" variant="secondary" icon={Pencil} title={t('partner.edit')} onPress={() => router.push({ pathname: '/platform/partner-edit', params: { id: p.id } })} />
                </View>
                <View className="flex-1">
                  <Button
                    size="md"
                    variant="brand"
                    icon={Inbox}
                    title={p.newEnquiries ? t('partner.enquiriesNew', { count: p.newEnquiries }) : t('enquiries.title')}
                    onPress={() => router.push({ pathname: '/platform/partner-enquiries', params: { id: p.id } })}
                  />
                </View>
              </View>
              {hasMessManager(p.category) ? (
                <Button icon={UtensilsCrossed} title={t('mess.open')} onPress={() => router.push({ pathname: '/platform/mess', params: { pid: p.id } })} />
              ) : null}
              {hasLaundryManager(p.category) ? (
                <Button icon={WashingMachine} title={t('laundry.open')} onPress={() => router.push({ pathname: '/platform/laundry', params: { pid: p.id } })} />
              ) : null}
            </Card>
          );
        })
      )}
      <View className="mt-4 gap-2">
        <Button variant="secondary" icon={Building2} title={t('platform.setUpPg')} onPress={startOnboarding} />
        <Button variant="ghost" icon={LogOut} title={t('more.logout')} onPress={() => void logout()} />
      </View>
    </Screen>
  );
}
