import { formatINR, LISTING_AMENITIES, type FoodOption, type ListingAmenity, type ListingSummary, type ReviewStatus } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Check, ExternalLink, Globe, Share2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, Share, View } from 'react-native';
import { PropertySwitcher } from '../../src/features/PropertySwitcher';
import { PhotoPicker } from '../../src/features/photos';
import { useSelectedProperty } from '../../src/features/queries';
import { api, SITE_URL } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { Button, Card, Choice, colors, ErrorBanner, Field, IconTile, Loading, Pill, Screen, Section, T, tap } from '../../src/ui';

interface Listing {
  exists: boolean;
  slug: string;
  published: boolean;
  locality: string;
  headline: string;
  description: string;
  food: FoodOption;
  amenities: ListingAmenity[];
  nearby: string[];
  rules: string;
  contactPhone: string;
  photos: string[];
  mapUrl: string | null;
  summary: ListingSummary;
  reviewStatus: ReviewStatus;
  reviewNote: string | null;
  verified: boolean;
}

const REVIEW_PILL = { PENDING: 'notice', APPROVED: 'occupied', REJECTED: 'blocked', SUSPENDED: 'blocked' } as const;

const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);

/** The property's page on the customer website. Vacancy and rent come live from the rooms. */
export default function ListingScreen() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const { property, properties } = useSelectedProperty(false);
  const key = ['org', orgId, 'listing', property?.id ?? ''] as const;
  const q = useQuery({ queryKey: key, queryFn: () => api<Listing>(`/properties/${property!.id}/listing`), enabled: !!orgId && !!property });
  const [d, setD] = useState<Omit<Listing, 'nearby' | 'photos' | 'summary' | 'exists' | 'slug' | 'reviewStatus' | 'reviewNote' | 'verified'> & { nearby: string; photos: string[]; mapUrl: string } | null>(null);
  useEffect(() => {
    if (!q.data) return;
    const l = q.data;
    const { reviewStatus: _r, reviewNote: _n, verified: _v, summary: _s, exists: _e, slug: _slug, ...rest } = l;
    setD({ ...rest, nearby: l.nearby.join('\n'), photos: l.photos, mapUrl: l.mapUrl ?? '', contactPhone: l.contactPhone.replace(/^\+91/, '') });
  }, [q.data]);

  const save = useMutation({
    mutationFn: (published: boolean) =>
      api<Listing>(`/properties/${property!.id}/listing`, {
        method: 'PUT',
        body: { ...d!, published, nearby: lines(d!.nearby), photos: d!.photos, mapUrl: d!.mapUrl.trim() || null },
      }),
    onSuccess: (data) => qc.setQueryData(key, data),
  });

  if (!property || q.isLoading || !d || !q.data) return <Screen edges={['bottom']}>{q.error ? <ErrorBanner message={errorMessage(t, q.error)} /> : <Loading />}</Screen>;
  const s = q.data.summary;
  const url = SITE_URL ? `${SITE_URL}/pg/${q.data.slug}` : null;
  const set = (patch: Partial<typeof d>) => setD({ ...d, ...patch });
  const toggle = (a: ListingAmenity) => set({ amenities: d.amenities.includes(a) ? d.amenities.filter((x) => x !== a) : [...d.amenities, a] });

  return (
    <Screen edges={['bottom']}>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <PropertySwitcher properties={properties} selectedId={property.id} allowAll={false} />

      <Card className="mb-5">
        <View className="flex-row items-center">
          <IconTile icon={Globe} tone="brand" size={40} />
          <View className="ml-3 flex-1">
            <T w="semibold" className="text-[16px]">
              {property.name}
            </T>
            <T className="text-[13px] text-ink-muted">{t('listing.live', { free: s.vacantBeds, total: s.totalBeds })}</T>
          </View>
          <Pill tone={!q.data.published ? 'ink' : REVIEW_PILL[q.data.reviewStatus]} label={!q.data.published ? t('listing.draft') : q.data.reviewStatus === 'APPROVED' ? t('listing.published') : t(`listing.review.${q.data.reviewStatus}`)} />
        </View>
        {q.data.published ? <T className="mt-3 text-[13px] text-ink-soft">{t(`listing.reviewHint.${q.data.reviewStatus}`)}</T> : null}
        {q.data.published && q.data.reviewNote && (q.data.reviewStatus === 'REJECTED' || q.data.reviewStatus === 'SUSPENDED') ? (
          <View className="mt-2 rounded-xl bg-notice-bg p-3">
            <T w="medium" className="text-[13px] text-notice">
              {t('listing.teamNote', { note: q.data.reviewNote })}
            </T>
          </View>
        ) : null}
        {q.data.verified ? (
          <View className="mt-2 flex-row items-center gap-1">
            <BadgeCheck size={14} color="#1d4ed8" />
            <T w="medium" className="text-xs" style={{ color: '#1d4ed8' }}>
              {t('listing.verified')}
            </T>
          </View>
        ) : null}
        {s.minRentPaise !== null ? (
          <T className="mt-3 text-[13px] text-ink-soft">
            {t('listing.rentRange', { from: formatINR(s.minRentPaise), to: formatINR(s.maxRentPaise ?? s.minRentPaise) })}
          </T>
        ) : null}
        <T className="mt-2 text-xs text-ink-muted">{t('listing.liveHint')}</T>
        {q.data.published && q.data.reviewStatus === 'APPROVED' && url ? (
          <View className="mt-3 flex-row gap-2">
            <View className="flex-1">
              <Button variant="secondary" size="md" icon={ExternalLink} title={t('listing.open')} onPress={() => void Linking.openURL(url)} />
            </View>
            <View className="flex-1">
              <Button variant="secondary" size="md" icon={Share2} title={t('common.share')} onPress={() => void Share.share({ message: url })} />
            </View>
          </View>
        ) : null}
      </Card>

      <Section title={t('listing.about')}>
        <Card>
          <Field label={t('listing.locality')} value={d.locality} onChangeText={(v) => set({ locality: v })} placeholder="Coral Park" />
          <Field label={t('listing.headline')} value={d.headline} onChangeText={(v) => set({ headline: v })} placeholder={t('listing.headlinePh')} />
          <Field label={t('listing.description')} value={d.description} onChangeText={(v) => set({ description: v })} multiline numberOfLines={4} placeholder={t('listing.descriptionPh')} />
          <Choice
            label={t('listing.food')}
            options={(['NONE', 'VEG', 'VEG_NONVEG'] as const).map((f) => ({ value: f, label: t(`listing.foods.${f}`) }))}
            value={d.food}
            onChange={(v) => set({ food: v })}
          />
        </Card>
      </Section>

      <Section title={t('listing.amenities')}>
        <Card>
          <View className="flex-row flex-wrap gap-2">
            {LISTING_AMENITIES.map((a) => {
              const on = d.amenities.includes(a);
              return (
                <Pressable
                  key={a}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() => {
                    tap();
                    toggle(a);
                  }}
                  className={`min-h-10 justify-center rounded-full border px-4 ${on ? 'border-ink bg-ink' : 'border-line-strong bg-surface'}`}
                >
                  <T w="medium" className="text-sm" style={{ color: on ? '#fff' : colors.ink.soft }}>
                    {t(`listing.amenity.${a}`)}
                  </T>
                </Pressable>
              );
            })}
          </View>
        </Card>
      </Section>

      <Section title={t('photos.title')}>
        <Card>
          <PhotoPicker value={d.photos} onChange={(photos) => setD((cur) => (cur ? { ...cur, photos } : cur))} uploadPath={`/properties/${property.id}/photos`} />
        </Card>
      </Section>

      <Section title={t('listing.more')}>
        <Card>
          <Field label={t('listing.nearby')} value={d.nearby} onChangeText={(v) => set({ nearby: v })} multiline numberOfLines={3} placeholder={t('listing.nearbyPh')} hint={t('listing.oneLine')} />
          <Field label={t('listing.rules')} value={d.rules} onChangeText={(v) => set({ rules: v })} multiline numberOfLines={3} placeholder={t('listing.rulesPh')} />
          <Field label={t('listing.contact')} prefix="+91" keyboardType="phone-pad" value={d.contactPhone} onChangeText={(v) => set({ contactPhone: v })} hint={t('listing.contactHint')} />
          <Field label={t('listing.map')} value={d.mapUrl} onChangeText={(v) => set({ mapUrl: v })} autoCapitalize="none" placeholder="https://maps.app.goo.gl/…" />
        </Card>
      </Section>

      <Button variant="brand" icon={Check} title={t('listing.publish')} onPress={() => save.mutate(true)} loading={save.isPending && save.variables === true} />
      {save.isSuccess && save.variables === true ? (
        <View className="mb-2 mt-1 rounded-xl bg-brand-soft p-3">
          <T w="medium" className="text-[13px] text-brand-dark">
            {q.data.reviewStatus === 'APPROVED' ? t('listing.reviewHint.APPROVED') : t('listing.sentForReview')}
          </T>
        </View>
      ) : null}
      <Button variant="ghost" title={q.data.published ? t('listing.unpublish') : t('listing.saveDraft')} onPress={() => save.mutate(false)} loading={save.isPending && save.variables === false} />
    </Screen>
  );
}
