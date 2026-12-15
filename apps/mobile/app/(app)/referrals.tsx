import { formatINR, type ReferralStatus } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Gift } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { tenantKeys } from '../../src/features/queries';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useAuth, useIsOwner } from '../../src/state/auth';
import { Button, Card, EmptyState, ErrorBanner, Field, Loading, Num, Pill, Screen, Section, T, type PillTone } from '../../src/ui';

interface Referral {
  id: string;
  propertyName: string;
  status: ReferralStatus;
  referrer: { stayId: string; tenantId: string; name: string; stayOpen: boolean };
  friend: { name: string; phone: string; tenantId: string | null; stayId: string | null };
  source: 'LINK' | 'MANUAL';
  rewardPaise: number;
  createdAt: string;
  decidedAt: string | null;
  note: string | null;
}

const TONE: Record<ReferralStatus, PillTone> = { ENQUIRED: 'brand', JOINED: 'notice', REWARDED: 'occupied', DECLINED: 'vacant' };

/** "Bring a friend": who brought whom, and the rewards the Owner still has to give. */
export default function Referrals() {
  const { t } = useTranslation();
  const orgId = useAuth((s) => s.currentOrgId);
  const q = useQuery({ queryKey: ['org', orgId, 'referrals'], queryFn: () => api<Referral[]>('/referrals'), enabled: !!orgId });
  if (q.isLoading) return <Screen edges={['bottom']}><Loading /></Screen>;
  const rows = q.data ?? [];
  const groups: { key: string; title: string; items: Referral[] }[] = [
    { key: 'joined', title: t('referrals.toReward'), items: rows.filter((r) => r.status === 'JOINED') },
    { key: 'enquired', title: t('referrals.enquired'), items: rows.filter((r) => r.status === 'ENQUIRED') },
    { key: 'done', title: t('referrals.done'), items: rows.filter((r) => r.status === 'REWARDED' || r.status === 'DECLINED') },
  ];
  return (
    <Screen edges={['bottom']}>
      {q.error ? <ErrorBanner message={errorMessage(t, q.error)} /> : null}
      <Card className="mb-5">
        <T className="text-[14px] text-ink-soft">{t('referrals.how')}</T>
      </Card>
      {rows.length === 0 ? <EmptyState icon={Gift} title={t('referrals.empty')} hint={t('referrals.emptyHint')} /> : null}
      {groups
        .filter((g) => g.items.length)
        .map((g) => (
          <Section key={g.key} title={g.title}>
            {g.items.map((r) => (
              <ReferralCard key={r.id} r={r} />
            ))}
          </Section>
        ))}
    </Screen>
  );
}

function ReferralCard({ r }: { r: Referral }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const isOwner = useIsOwner();
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState('');
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['org', orgId, 'referrals'] });
    await qc.invalidateQueries({ queryKey: tenantKeys.all(orgId) });
  };
  const reward = useMutation({
    mutationFn: () => api<{ whatsappUrl: string }>(`/referrals/${r.id}/reward`, { method: 'POST', body: {} }),
    onSuccess: async (res) => {
      await refresh();
      void Linking.openURL(res.whatsappUrl);
    },
  });
  const decline = useMutation({
    mutationFn: () => api(`/referrals/${r.id}/decline`, { method: 'POST', body: { note: note.trim() } }),
    onSuccess: async () => {
      setDeclining(false);
      await refresh();
    },
  });
  return (
    <Card className="mb-3">
      <View className="flex-row items-start justify-between">
        <View className="flex-1 pr-3">
          <T w="semibold" className="text-[15px]" onPress={() => router.push({ pathname: '/tenant/[id]', params: { id: r.referrer.tenantId } })}>
            {r.referrer.name}
          </T>
          <T className="mt-0.5 text-[13px] text-ink-muted">
            {t('referrals.brought', { friend: r.friend.name })} · {r.propertyName}
          </T>
        </View>
        <Pill tone={TONE[r.status]} label={t(`referrals.status.${r.status}`)} />
      </View>
      {r.status === 'JOINED' || r.status === 'REWARDED' ? (
        <Num w="semibold" className="mt-2 text-[15px]">
          {t('referrals.reward', { amount: formatINR(r.rewardPaise) })}
        </Num>
      ) : null}
      {r.status === 'ENQUIRED' ? <T className="mt-2 text-[13px] text-ink-soft">{t('referrals.enquiredHint')}</T> : null}
      {r.status === 'DECLINED' && r.note ? <T className="mt-2 text-[13px] text-ink-muted">{r.note}</T> : null}
      {reward.error ? <ErrorBanner message={errorMessage(t, reward.error)} /> : null}
      {decline.error ? <ErrorBanner message={errorMessage(t, decline.error)} /> : null}
      {r.status === 'JOINED' ? (
        isOwner ? (
          declining ? (
            <View className="mt-3">
              <Field label={t('referrals.declineWhy')} value={note} onChangeText={setNote} placeholder={t('referrals.declinePh')} maxLength={300} />
              <View className="flex-row gap-2">
                <View className="flex-1">
                  <Button size="md" variant="secondary" title={t('common.cancel')} onPress={() => setDeclining(false)} />
                </View>
                <View className="flex-1">
                  <Button size="md" variant="danger" title={t('referrals.decline')} disabled={note.trim().length < 3} loading={decline.isPending} onPress={() => decline.mutate()} />
                </View>
              </View>
            </View>
          ) : (
            <View className="mt-3 gap-2">
              <Button size="md" variant="brand" title={t('referrals.give', { amount: formatINR(r.rewardPaise) })} loading={reward.isPending} disabled={!r.referrer.stayOpen} onPress={() => reward.mutate()} />
              {!r.referrer.stayOpen ? <T className="text-xs text-ink-muted">{t('referrals.referrerLeft')}</T> : null}
              <T w="semibold" className="text-center text-[13px] text-ink-muted" onPress={() => setDeclining(true)}>
                {t('referrals.noReward')}
              </T>
            </View>
          )
        ) : (
          <T className="mt-2 text-xs text-ink-muted">{t('referrals.ownerDecides')}</T>
        )
      ) : null}
    </Card>
  );
}
