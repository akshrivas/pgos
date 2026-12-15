import { formatDisplayDate, type ReviewStatus } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { BadgeCheck, Building2, Check, Inbox, LogOut, Pause, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { REVIEW_TONE, type AdminListing, type PartnerFull } from '../../src/features/platform';
import { api, SITE_URL } from '../../src/lib/api';
import { errorMessage, fieldError } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { Button, Card, Checkbox, Choice, EmptyState, ErrorBanner, Field, Loading, Pill, Screen, Stat, T } from '../../src/ui';

interface Summary {
  organizations: number;
  properties: number;
  listings: Partial<Record<ReviewStatus, number>>;
  partners: Partial<Record<ReviewStatus, number>>;
  enquiries7d: number;
  partnerEnquiries7d: number;
  students: number;
  students7d: number;
}

type Kind = 'listings' | 'partners' | 'ratings';

interface AdminRating {
  id: string;
  overall: number;
  comment: string;
  month: string;
  ownerReply: string | null;
  propertyName: string;
  city: string;
  hidden: boolean;
  hiddenNote: string | null;
}
const STATUSES: ReviewStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'];

/** Platform admin (Marketplace FSD §11): approve, reject, suspend and verify PG listings and partners. */
export default function Admin() {
  const { t } = useTranslation();
  const status = useAuth((s) => s.status);
  const logout = useAuth((s) => s.logout);
  const startOnboarding = useAuth((s) => s.startOnboarding);
  const [kind, setKind] = useState<Kind>('listings');
  const [filter, setFilter] = useState<ReviewStatus>('PENDING');
  const summary = useQuery({ queryKey: ['platform', 'summary'], queryFn: () => api<Summary>('/admin/summary') });
  const listings = useQuery({ queryKey: ['platform', 'listings', filter], queryFn: () => api<AdminListing[]>(`/admin/listings?status=${filter}`), enabled: kind === 'listings' });
  const partners = useQuery({ queryKey: ['platform', 'partners', filter], queryFn: () => api<PartnerFull[]>(`/admin/partners?status=${filter}`), enabled: kind === 'partners' });
  const ratings = useQuery({ queryKey: ['platform', 'ratings'], queryFn: () => api<AdminRating[]>('/admin/ratings'), enabled: kind === 'ratings' });
  const q = kind === 'listings' ? listings : kind === 'partners' ? partners : ratings;
  const s = summary.data;

  return (
    <Screen edges={['bottom']}>
      {summary.error ? <ErrorBanner message={errorMessage(t, summary.error)} /> : null}
      {s ? (
        <Card className="mb-5">
          <View className="flex-row flex-wrap gap-y-4">
            <View className="w-1/2">
              <Stat label={t('admin.pendingListings')} value={String(s.listings.PENDING ?? 0)} tone={(s.listings.PENDING ?? 0) > 0 ? 'warn' : 'default'} />
            </View>
            <View className="w-1/2">
              <Stat label={t('admin.pendingPartners')} value={String(s.partners.PENDING ?? 0)} tone={(s.partners.PENDING ?? 0) > 0 ? 'warn' : 'default'} />
            </View>
            <View className="w-1/2">
              <Stat label={t('admin.liveListings')} value={String(s.listings.APPROVED ?? 0)} tone="good" />
            </View>
            <View className="w-1/2">
              <Stat label={t('admin.livePartners')} value={String(s.partners.APPROVED ?? 0)} tone="good" />
            </View>
            <View className="w-1/2">
              <Stat label={t('admin.owners')} value={String(s.organizations)} />
            </View>
            <View className="w-1/2">
              <Stat label={t('admin.enquiries7d')} value={String(s.enquiries7d + s.partnerEnquiries7d)} />
            </View>
            <View className="w-1/2">
              <Stat label={t('admin.students')} value={String(s.students ?? 0)} />
            </View>
            <View className="w-1/2">
              <Stat label={t('admin.students7d')} value={String(s.students7d ?? 0)} />
            </View>
          </View>
        </Card>
      ) : null}

      <Choice
        options={[
          { value: 'listings' as const, label: t('admin.tabListings') },
          { value: 'partners' as const, label: t('admin.tabPartners') },
          { value: 'ratings' as const, label: t('admin.tabRatings') },
        ]}
        value={kind}
        onChange={setKind}
      />
      {kind !== 'ratings' ? (
        <View className="mt-3">
          <Choice options={STATUSES.map((v) => ({ value: v, label: t(`admin.status.${v}`) }))} value={filter} onChange={setFilter} />
        </View>
      ) : null}
      <View className="mt-4">
        {q.error ? <ErrorBanner message={errorMessage(t, q.error)} /> : null}
        {q.isLoading ? (
          <Loading />
        ) : kind === 'ratings' ? (
          (ratings.data ?? []).length === 0 ? (
            <EmptyState icon={Inbox} title={t('admin.noRatings')} hint={t('admin.noRatingsHint')} />
          ) : (
            ratings.data!.map((r) => <RatingModCard key={r.id} r={r} />)
          )
        ) : kind === 'listings' ? (
          (listings.data ?? []).length === 0 ? (
            <EmptyState icon={Inbox} title={t('admin.emptyQueue')} hint={t('admin.emptyQueueHint')} />
          ) : (
            listings.data!.map((l) => <ReviewCard key={l.id} kind="listings" id={l.id} status={l.reviewStatus} note={l.reviewNote} verified={l.verified} title={l.name} subtitle={`${l.orgName} · ${[l.locality, l.city].filter(Boolean).join(', ')}`} body={[l.headline, l.description].filter(Boolean).join('\n\n')} meta={`${l.contactPhone} · ${t('admin.updated', { date: formatDisplayDate(l.updatedAt.slice(0, 10)) })}`} link={SITE_URL ? `${SITE_URL}/pg/${l.slug}` : null} />)
          )
        ) : (partners.data ?? []).length === 0 ? (
          <EmptyState icon={Inbox} title={t('admin.emptyQueue')} hint={t('admin.emptyQueueHint')} />
        ) : (
          partners.data!.map((p) => (
            <ReviewCard
              key={p.id}
              kind="partners"
              id={p.id}
              status={p.status}
              note={p.reviewNote}
              verified={p.verified}
              title={p.businessName}
              subtitle={`${t(`partner.category.${p.category}`)} · ${[p.locality, p.city].filter(Boolean).join(', ')}`}
              body={[p.headline, p.description, p.timings].filter(Boolean).join('\n\n')}
              meta={`${p.contactName} · ${p.phone}`}
              link={SITE_URL ? `${SITE_URL}/service/${p.slug}` : null}
            />
          ))
        )}
      </View>

      {status === 'admin' ? (
        <View className="mt-6 gap-2">
          <Button variant="secondary" icon={Building2} title={t('platform.setUpPg')} onPress={startOnboarding} />
          <Button variant="ghost" icon={LogOut} title={t('more.logout')} onPress={() => void logout()} />
        </View>
      ) : (
        <View className="mt-6">
          <Button variant="ghost" title={t('common.back')} onPress={() => router.back()} />
        </View>
      )}
      <View className="h-4" />
      <T className="text-center text-xs text-ink-faint">{t('admin.footer')}</T>
    </Screen>
  );
}

function ReviewCard(props: { kind: Kind; id: string; status: ReviewStatus; note: string | null; verified: boolean; title: string; subtitle: string; body: string; meta: string; link: string | null }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [verified, setVerified] = useState(props.verified);
  const decide = useMutation({
    mutationFn: (status: 'APPROVED' | 'REJECTED' | 'SUSPENDED') => api(`/admin/${props.kind}/${props.id}/review`, { method: 'POST', body: { status, note: note.trim() || undefined, verified } }),
    onSuccess: () => {
      setNote('');
      void qc.invalidateQueries({ queryKey: ['platform'] });
    },
  });
  const issues = (decide.error as { details?: unknown } | null)?.details;
  const fieldErr = Array.isArray(issues) ? fieldError(t, (issues as { path: string; message: string }[]).find((i) => i.path === 'note')?.message) : undefined;
  return (
    <Card className="mb-3">
      <View className="flex-row items-start">
        <View className="flex-1 pr-2">
          <T w="semibold" className="text-[16px]">
            {props.title}
          </T>
          <T className="mt-0.5 text-[13px] text-ink-muted">{props.subtitle}</T>
        </View>
        <Pill tone={REVIEW_TONE[props.status]} label={t(`admin.status.${props.status}`)} />
      </View>
      {props.verified ? (
        <View className="mt-2 flex-row items-center gap-1">
          <BadgeCheck size={14} color="#1d4ed8" />
          <T w="medium" className="text-xs" style={{ color: '#1d4ed8' }}>
            {t('admin.verified')}
          </T>
        </View>
      ) : null}
      {props.body ? (
        <T className="mt-3 text-[14px] text-ink-soft" numberOfLines={8}>
          {props.body}
        </T>
      ) : null}
      <T className="mt-2 text-xs text-ink-muted">{props.meta}</T>
      {props.note ? <T className="mt-2 text-xs text-ink-soft">{t('admin.lastNote', { note: props.note })}</T> : null}
      {props.link && props.status === 'APPROVED' ? (
        <T w="semibold" className="mt-2 text-[13px] text-brand" onPress={() => void Linking.openURL(props.link!)}>
          {t('admin.openPage')}
        </T>
      ) : null}
      <View className="mt-3">
        <Field label={t('admin.note')} value={note} onChangeText={setNote} placeholder={t('admin.notePh')} error={fieldErr} />
        <Checkbox checked={verified} onChange={setVerified} label={t('admin.markVerified')} />
      </View>
      {decide.error && !fieldErr ? <ErrorBanner message={errorMessage(t, decide.error)} /> : null}
      <View className="mt-3 flex-row gap-2">
        {props.status !== 'APPROVED' || verified !== props.verified ? (
          <View className="flex-1">
            <Button size="md" variant="brand" icon={Check} title={t('admin.approve')} loading={decide.isPending && decide.variables === 'APPROVED'} onPress={() => decide.mutate('APPROVED')} />
          </View>
        ) : null}
        {props.status === 'PENDING' ? (
          <View className="flex-1">
            <Button size="md" variant="secondary" icon={X} title={t('admin.reject')} loading={decide.isPending && decide.variables === 'REJECTED'} onPress={() => decide.mutate('REJECTED')} />
          </View>
        ) : null}
        {props.status === 'APPROVED' ? (
          <View className="flex-1">
            <Button size="md" variant="secondary" icon={Pause} title={t('admin.suspend')} loading={decide.isPending && decide.variables === 'SUSPENDED'} onPress={() => decide.mutate('SUSPENDED')} />
          </View>
        ) : null}
      </View>
    </Card>
  );
}

/** A resident's comment, newest first. Hiding needs a note; the owner sees the note in the app. */
function RatingModCard({ r }: { r: AdminRating }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const act = useMutation({
    mutationFn: (hide: boolean) => api(`/admin/ratings/${r.id}/${hide ? 'hide' : 'show'}`, { method: 'POST', body: hide ? { note: note.trim() } : {} }),
    onSuccess: () => {
      setNote('');
      void qc.invalidateQueries({ queryKey: ['platform', 'ratings'] });
    },
  });
  const issues = (act.error as { details?: unknown } | null)?.details;
  const fieldErr = Array.isArray(issues) ? fieldError(t, (issues as { path: string; message: string }[]).find((i) => i.path === 'note')?.message) : undefined;
  return (
    <Card className="mb-3">
      <View className="flex-row items-start">
        <View className="flex-1 pr-2">
          <T w="semibold" className="text-[16px]">
            {r.propertyName}
          </T>
          <T className="mt-0.5 text-[13px] text-ink-muted">
            {r.city} · ★ {r.overall.toFixed(1)} · {r.month}
          </T>
        </View>
        {r.hidden ? <Pill tone="blocked" label={t('ratings.hidden')} /> : null}
      </View>
      <T className="mt-3 text-[14px] text-ink-soft">“{r.comment}”</T>
      {r.ownerReply ? <T className="mt-2 text-xs text-ink-muted">{t('admin.ownerReply', { reply: r.ownerReply })}</T> : null}
      {r.hiddenNote ? <T className="mt-2 text-xs text-ink-soft">{t('admin.lastNote', { note: r.hiddenNote })}</T> : null}
      {act.error && !fieldErr ? <ErrorBanner message={errorMessage(t, act.error)} /> : null}
      {r.hidden ? (
        <View className="mt-3">
          <Button size="md" variant="secondary" icon={Check} title={t('admin.showRating')} loading={act.isPending} onPress={() => act.mutate(false)} />
        </View>
      ) : (
        <View className="mt-3">
          <Field label={t('admin.note')} value={note} onChangeText={setNote} placeholder={t('admin.hideNotePh')} error={fieldErr} />
          <Button size="md" variant="secondary" icon={X} title={t('admin.hideRating')} loading={act.isPending} onPress={() => act.mutate(true)} />
        </View>
      )}
    </Card>
  );
}
