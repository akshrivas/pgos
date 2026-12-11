import { formatDisplayDate, formatINR } from '@pgos/shared';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { CircleCheckBig, IndianRupee, MessageCircle } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, View } from 'react-native';
import { messKey, messPath, type MessDue } from '../../src/features/mess';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { Avatar, Button, Card, EmptyState, ErrorBanner, Loading, Num, Pill, Screen, T } from '../../src/ui';

/** Who owes money (MS-4), biggest first, with one-tap WhatsApp reminders. */
export default function MessDuesScreen() {
  const { t, i18n } = useTranslation();
  const { pid } = useLocalSearchParams<{ pid: string }>();
  const lang = i18n.language === 'hi' ? 'hi' : 'en';
  const q = useQuery({ queryKey: messKey(pid, 'dues', lang), queryFn: () => api<MessDue[]>(messPath(pid, `/dues?lang=${lang}`)) });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBanner message={errorMessage(t, q.error)} onRetry={() => void q.refetch()} />;
  const rows = q.data ?? [];
  const total = rows.reduce((s, r) => s + r.balancePaise, 0);

  return (
    <Screen edges={['bottom']}>
      {rows.length === 0 ? (
        <EmptyState icon={CircleCheckBig} title={t('mess.noDues')} hint={t('mess.noDuesHint')} />
      ) : (
        <>
          <Card className="mb-4">
            <T w="medium" className="text-xs text-ink-muted">
              {t('mess.totalDue', { count: rows.length })}
            </T>
            <Num className="text-[32px] text-notice">{formatINR(total)}</Num>
          </Card>
          {rows.map((r) => (
            <Card key={r.id} className="mb-3">
              <Pressable onPress={() => router.push({ pathname: '/platform/mess-member', params: { pid, id: r.id } })} className="flex-row items-center">
                <Avatar name={r.name} size={40} />
                <View className="ml-3 flex-1">
                  <T w="semibold">{r.name}</T>
                  <T className="text-[12px] text-ink-muted">
                    {r.planName}
                    {r.endDate ? ` · ${t('mess.lastDay', { date: formatDisplayDate(r.endDate) })}` : ''}
                  </T>
                </View>
                <Num className="text-[17px] text-notice">{formatINR(r.balancePaise)}</Num>
              </Pressable>
              <View className="mt-3 flex-row gap-2">
                <View className="flex-1">
                  <Button size="md" variant="secondary" icon={r.whatsappGuardian ? undefined : MessageCircle} title={t('mess.remindShort')} onPress={() => void Linking.openURL(r.whatsapp)} />
                </View>
                {r.whatsappGuardian ? (
                  <View className="flex-1">
                    <Button size="md" variant="secondary" title={t('mess.parent')} onPress={() => void Linking.openURL(r.whatsappGuardian!)} />
                  </View>
                ) : null}
                <View className="flex-1">
                  <Button size="md" variant="brand" icon={r.whatsappGuardian ? undefined : IndianRupee} title={t('mess.collectShort')} onPress={() => router.push({ pathname: '/platform/mess-pay', params: { pid, memberId: r.id } })} />
                </View>
              </View>
            </Card>
          ))}
          <View className="items-center">
            <Pill tone="ink" caps={false} label={t('mess.remindHint')} />
          </View>
        </>
      )}
    </Screen>
  );
}
