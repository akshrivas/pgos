import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { BarChart3, Building2, CalendarCheck, Gift, Globe, History, Inbox, LogOut, MessageSquareText, ShieldCheck, SlidersHorizontal, Star, UsersRound } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import type { Language } from '@pgos/shared';
import { HINDI_ENABLED } from '../../../src/i18n';
import { api } from '../../../src/lib/api';
import type { UserInfo } from '../../../src/lib/types';
import { useAuth, useMembership } from '../../../src/state/auth';
import { Avatar, Card, Choice, Header, ListGroup, ListItem, Pill, Screen, T } from '../../../src/ui';

/** FSD §7 More tab. Managers do not see Properties, Rent settings or Team. */
export default function More() {
  const { t } = useTranslation();
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const logout = useAuth((s) => s.logout);
  const membership = useMembership();
  const isOwner = membership?.role === 'OWNER';
  const isPlatformAdmin = useAuth((s) => s.isPlatformAdmin);

  const changeLanguage = useMutation({
    mutationFn: (language: Language) => api<{ user: UserInfo }>('/me', { method: 'PATCH', body: { language } }),
    onSuccess: (res) => setUser(res.user),
  });

  return (
    <Screen>
      <Header title={t('more.title')} />
      <Card className="mb-6 flex-row items-center">
        <Avatar name={user?.name ?? ''} size={56} />
        <View className="ml-4 flex-1">
          <T w="semibold" className="text-lg">
            {user?.name}
          </T>
          <T className="mt-0.5 text-sm text-ink-muted">{user?.phone}</T>
          {membership ? (
            <View className="mt-2 flex-row items-center gap-2">
              <Pill tone="brand" label={t(`more.role.${membership.role}`)} />
              <T w="medium" numberOfLines={1} className="flex-1 text-[13px] text-ink-soft">
                {membership.orgName}
              </T>
            </View>
          ) : null}
        </View>
      </Card>

      {isOwner ? (
        <>
          <T w="semibold" className="mb-2 ml-1 text-xs uppercase text-ink-muted" style={{ letterSpacing: 0.8 }}>
            {t('more.business')}
          </T>
          <ListGroup>
            <ListItem icon={Building2} tone="brand" title={t('more.properties')} onPress={() => router.push('/properties')} />
            <ListItem icon={Globe} tone="info" title={t('more.listing')} onPress={() => router.push('/listing')} />
            <ListItem icon={UsersRound} tone="info" title={t('more.team')} onPress={() => router.push('/team')} />
            <ListItem icon={SlidersHorizontal} tone="notice" title={t('more.rentSettings')} onPress={() => router.push('/rent-settings')} />
            <ListItem icon={MessageSquareText} tone="ink" title={t('more.templates')} onPress={() => router.push('/templates')} last />
          </ListGroup>
        </>
      ) : null}

      {isPlatformAdmin ? (
        <>
          <T w="semibold" className="mb-2 ml-1 text-xs uppercase text-ink-muted" style={{ letterSpacing: 0.8 }}>
            {t('more.platform')}
          </T>
          <ListGroup>
            <ListItem icon={ShieldCheck} tone="info" title={t('more.admin')} onPress={() => router.push('/platform/admin')} last />
          </ListGroup>
        </>
      ) : null}

      <T w="semibold" className="mb-2 ml-1 text-xs uppercase text-ink-muted" style={{ letterSpacing: 0.8 }}>
        {t('more.account')}
      </T>
      <ListGroup>
        <ListItem icon={CalendarCheck} tone="brand" title={t('more.attendance')} onPress={() => router.push('/attendance')} />
        <ListItem icon={Inbox} tone="notice" title={t('more.enquiries')} onPress={() => router.push('/enquiries')} />
        <ListItem icon={Star} tone="notice" title={t('more.ratings')} onPress={() => router.push('/ratings')} />
        <ListItem icon={Gift} tone="brand" title={t('more.referrals')} onPress={() => router.push('/referrals')} />
        <ListItem icon={BarChart3} tone="brand" title={t('reports.title')} onPress={() => router.push('/reports')} />
        <ListItem icon={History} tone="ink" title={t('more.activity')} onPress={() => router.push('/activity')} />
        <ListItem icon={LogOut} title={t('more.logout')} destructive onPress={() => void logout()} last />
      </ListGroup>

      {HINDI_ENABLED ? (
        <Choice
          label={t('more.language')}
          options={[
            { value: 'hi' as const, label: 'हिंदी' },
            { value: 'en' as const, label: 'English' },
          ]}
          value={user?.language ?? 'hi'}
          onChange={(lang) => changeLanguage.mutate(lang)}
        />
      ) : null}
      <T className="mt-2 text-center text-xs text-ink-faint">{t('more.version')}</T>
    </Screen>
  );
}
