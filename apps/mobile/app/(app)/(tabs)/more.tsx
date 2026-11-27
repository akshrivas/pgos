import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, Text, View } from 'react-native';
import type { Language } from '@pgos/shared';
import { api } from '../../../src/lib/api';
import type { UserInfo } from '../../../src/lib/types';
import { useAuth, useMembership } from '../../../src/state/auth';
import { Card, Choice, Row, Screen, Subtitle, Title } from '../../../src/ui';

/** FSD §7 More tab. Managers do not see Properties, Rent settings or Team. */
export default function More() {
  const { t } = useTranslation();
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const logout = useAuth((s) => s.logout);
  const membership = useMembership();
  const isOwner = membership?.role === 'OWNER';
  const soon = () => Alert.alert(t('common.comingSoon'));

  const changeLanguage = useMutation({
    mutationFn: (language: Language) => api<{ user: UserInfo }>('/me', { method: 'PATCH', body: { language } }),
    onSuccess: (res) => setUser(res.user),
  });

  return (
    <Screen padded={false}>
      <View className="px-4">
        <Title>{t('more.title')}</Title>
        <Card>
          <Text className="text-lg font-semibold text-ink">{user?.name}</Text>
          <Text className="text-sm text-ink-muted">{user?.phone}</Text>
          {membership ? (
            <Text className="mt-1 text-sm text-ink-muted">
              {membership.orgName} · {t(`more.role.${membership.role}`)}
            </Text>
          ) : null}
        </Card>
      </View>

      {isOwner ? (
        <>
          <Row icon="business-outline" title={t('more.properties')} onPress={soon} />
          <Row icon="people-circle-outline" title={t('more.team')} onPress={() => router.push('/team')} />
          <Row icon="options-outline" title={t('more.rentSettings')} onPress={soon} />
          <Row icon="chatbubbles-outline" title={t('more.templates')} onPress={soon} />
        </>
      ) : null}
      <Row icon="time-outline" title={t('more.activity')} onPress={soon} />

      <View className="px-4">
        <Subtitle>{t('more.language')}</Subtitle>
        <Choice
          options={[
            { value: 'hi' as const, label: 'हिंदी' },
            { value: 'en' as const, label: 'English' },
          ]}
          value={user?.language ?? 'hi'}
          onChange={(lang) => changeLanguage.mutate(lang)}
        />
      </View>
      <Row icon="log-out-outline" title={t('more.logout')} onPress={() => void logout()} right={null} />
    </Screen>
  );
}
