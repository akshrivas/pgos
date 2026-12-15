import { RATING_CATEGORIES, type RatingCategory, type RatingScores } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useAuth, useIsOwner } from '../../src/state/auth';
import { Button, Card, colors, EmptyState, ErrorBanner, Field, Loading, Num, Pill, ProgressBar, Screen, Section, T } from '../../src/ui';

interface Review {
  id: string;
  overall: number;
  scores: RatingScores;
  comment: string;
  month: string;
  ownerReply: string | null;
  hidden: boolean;
  hiddenNote: string | null;
}

interface PropertyRatings {
  propertyId: string;
  propertyName: string;
  invited: number;
  received: number;
  minToShow: number;
  summary: { count: number; average: number; categories: Record<RatingCategory, number | null> } | null;
  reviews: Review[];
}

/** Ratings by verified residents, per property. Reviews show once there are three (anonymity). */
export default function Ratings() {
  const { t } = useTranslation();
  const orgId = useAuth((s) => s.currentOrgId);
  const q = useQuery({ queryKey: ['org', orgId, 'ratings'], queryFn: () => api<PropertyRatings[]>('/ratings'), enabled: !!orgId });

  if (q.isLoading) return <Screen edges={['bottom']}><Loading /></Screen>;
  const rows = q.data ?? [];
  return (
    <Screen edges={['bottom']}>
      {q.error ? <ErrorBanner message={errorMessage(t, q.error)} /> : null}
      <Card className="mb-5">
        <T className="text-[14px] text-ink-soft">{t('ratings.how')}</T>
      </Card>
      {rows.every((p) => p.invited === 0) ? <EmptyState icon={Star} title={t('ratings.empty')} hint={t('ratings.emptyHint')} /> : null}
      {rows
        .filter((p) => p.invited > 0)
        .map((p) => (
          <Section key={p.propertyId} title={p.propertyName}>
            <Card className="mb-3">
              {p.summary ? (
                <>
                  <View className="flex-row items-center">
                    <Num w="bold" className="text-4xl">
                      {p.summary.average.toFixed(1)}
                    </Num>
                    <View className="ml-3">
                      <Stars value={p.summary.average} />
                      <T className="mt-1 text-[13px] text-ink-muted">{t('ratings.count', { count: p.summary.count })}</T>
                    </View>
                  </View>
                  <View className="mt-4 gap-2.5">
                    {RATING_CATEGORIES.filter((c) => p.summary!.categories[c] !== null).map((c) => (
                      <View key={c} className="flex-row items-center">
                        <T className="w-36 text-[13px] text-ink-soft">{t(`ratings.cat.${c}`)}</T>
                        <View className="flex-1">
                          <ProgressBar value={(p.summary!.categories[c] ?? 0) / 5} />
                        </View>
                        <Num w="semibold" className="ml-3 w-8 text-right text-[13px]">
                          {(p.summary!.categories[c] ?? 0).toFixed(1)}
                        </Num>
                      </View>
                    ))}
                  </View>
                </>
              ) : (
                <T className="text-[14px] text-ink-soft">{t('ratings.waiting', { received: p.received, min: p.minToShow })}</T>
              )}
              <T className="mt-3 text-xs text-ink-muted">{t('ratings.asked', { invited: p.invited, received: p.received })}</T>
            </Card>
            {p.reviews.map((r) => (
              <ReviewCard key={r.id} r={r} />
            ))}
          </Section>
        ))}
    </Screen>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <View className="flex-row">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={16} color={colors.notice.DEFAULT} fill={n <= Math.round(value) ? colors.notice.DEFAULT : 'transparent'} />
      ))}
    </View>
  );
}

function ReviewCard({ r }: { r: Review }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const isOwner = useIsOwner();
  const [editing, setEditing] = useState(false);
  const [reply, setReply] = useState(r.ownerReply ?? '');
  const save = useMutation({
    mutationFn: () => api(`/ratings/${r.id}/reply`, { method: 'PUT', body: { reply: reply.trim() } }),
    onSuccess: async () => {
      setEditing(false);
      await qc.invalidateQueries({ queryKey: ['org', orgId, 'ratings'] });
    },
  });
  return (
    <Card className="mb-3">
      <View className="flex-row items-center justify-between">
        <Stars value={r.overall} />
        <T className="text-xs text-ink-muted">{t('ratings.resident', { month: r.month })}</T>
      </View>
      {r.hidden ? (
        <View className="mt-2">
          <Pill tone="blocked" label={t('ratings.hidden')} />
          {r.hiddenNote ? <T className="mt-1 text-xs text-ink-muted">{r.hiddenNote}</T> : null}
        </View>
      ) : null}
      {r.comment ? <T className="mt-2 text-[14px] text-ink-soft">“{r.comment}”</T> : null}
      {r.ownerReply && !editing ? (
        <View className="mt-3 rounded-xl bg-surface-sunken px-3 py-2">
          <T w="semibold" className="text-xs text-ink-muted">
            {t('ratings.yourReply')}
          </T>
          <T className="mt-0.5 text-[14px]">{r.ownerReply}</T>
        </View>
      ) : null}
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      {isOwner ? (
        editing ? (
          <View className="mt-3">
            <Field label={t('ratings.replyLabel')} value={reply} onChangeText={setReply} placeholder={t('ratings.replyPh')} multiline maxLength={600} hint={t('ratings.replyHint')} />
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button size="md" variant="secondary" title={t('common.cancel')} onPress={() => setEditing(false)} />
              </View>
              <View className="flex-1">
                <Button size="md" variant="brand" title={t('ratings.saveReply')} loading={save.isPending} onPress={() => save.mutate()} />
              </View>
            </View>
          </View>
        ) : (
          <T w="semibold" className="mt-3 text-[13px] text-brand" onPress={() => setEditing(true)}>
            {r.ownerReply ? t('ratings.editReply') : t('ratings.reply')}
          </T>
        )
      ) : null}
    </Card>
  );
}
