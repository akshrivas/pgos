import { PARTNER_CATEGORIES, PRICE_UNITS, type PartnerCategory, type PriceUnit } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { PhotoPicker } from '../../src/features/photos';
import type { PartnerFull } from '../../src/features/platform';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { Button, Card, Checkbox, colors, ErrorBanner, Field, Loading, Screen, Section, T, tap } from '../../src/ui';

interface Draft {
  businessName: string;
  contactName: string;
  category: PartnerCategory;
  city: string;
  locality: string;
  headline: string;
  description: string;
  price: string;
  priceUnit: PriceUnit;
  timings: string;
  offerings: string;
  photos: string[];
  mapUrl: string;
  contactPhone: string;
  available: boolean;
}

const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);

function Pills<V extends string>({ options, value, onChange }: { options: { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  return (
    <View className="mb-4 flex-row flex-wrap gap-2">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => {
              tap();
              onChange(o.value);
            }}
            className={`min-h-10 justify-center rounded-full border px-4 ${on ? 'border-ink bg-ink' : 'border-line-strong bg-surface'}`}
          >
            <T w="medium" className="text-sm" style={{ color: on ? '#fff' : colors.ink.soft }}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The partner edits what students see. Approved businesses update live; others go to the team for review. */
export default function PartnerEdit() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['platform', 'mine'], queryFn: () => api<PartnerFull[]>('/partner') });
  const p = q.data?.find((x) => x.id === id);
  const [d, setD] = useState<Draft | null>(null);
  useEffect(() => {
    if (!p || d) return;
    setD({
      businessName: p.businessName,
      contactName: p.contactName,
      category: p.category,
      city: p.city,
      locality: p.locality,
      headline: p.headline,
      description: p.description,
      price: p.priceFromPaise === null ? '' : String(Math.round(p.priceFromPaise / 100)),
      priceUnit: p.priceUnit,
      timings: p.timings,
      offerings: p.offerings.join('\n'),
      photos: p.photos,
      mapUrl: p.mapUrl ?? '',
      contactPhone: p.contactPhone.replace(/^\+91/, ''),
      available: p.available,
    });
  }, [p, d]);

  const save = useMutation({
    mutationFn: () =>
      api<PartnerFull>(`/partner/${id}`, {
        method: 'PUT',
        body: {
          businessName: d!.businessName,
          contactName: d!.contactName,
          category: d!.category,
          city: d!.city,
          locality: d!.locality,
          headline: d!.headline,
          description: d!.description,
          priceFromPaise: d!.price.replace(/\D/g, '') ? Number(d!.price.replace(/\D/g, '')) * 100 : null,
          priceUnit: d!.priceUnit,
          timings: d!.timings,
          offerings: lines(d!.offerings),
          photos: d!.photos,
          mapUrl: d!.mapUrl.trim() || null,
          contactPhone: d!.contactPhone,
          available: d!.available,
        },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['platform'] });
      router.back();
    },
  });

  if (!d) return <Screen edges={['bottom']}>{q.error ? <ErrorBanner message={errorMessage(t, q.error)} /> : <Loading />}</Screen>;
  const set = (patch: Partial<Draft>) => setD({ ...d, ...patch });

  return (
    <Screen edges={['bottom']}>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <Card className="mb-5">
        <Checkbox checked={d.available} onChange={(v) => set({ available: v })} label={t('partner.availableToggle')} />
        <T className="mt-1 text-xs text-ink-muted">{t('partner.availableHint')}</T>
      </Card>

      <Section title={t('partner.about')}>
        <Card>
          <Field label={t('partner.businessName')} value={d.businessName} onChangeText={(v) => set({ businessName: v })} />
          <T w="medium" className="mb-1.5 text-[13px] text-ink-soft">
            {t('partner.categoryLabel')}
          </T>
          <Pills options={PARTNER_CATEGORIES.map((c) => ({ value: c, label: t(`partner.category.${c}`) }))} value={d.category} onChange={(v) => set({ category: v })} />
          <Field label={t('partner.headline')} value={d.headline} onChangeText={(v) => set({ headline: v })} placeholder={t('partner.headlinePh')} />
          <Field label={t('partner.description')} value={d.description} onChangeText={(v) => set({ description: v })} multiline numberOfLines={4} placeholder={t('partner.descriptionPh')} />
        </Card>
      </Section>

      <Section title={t('partner.priceSection')}>
        <Card>
          <Field label={t('partner.price')} prefix="₹" keyboardType="number-pad" value={d.price} onChangeText={(v) => set({ price: v })} hint={t('partner.priceHint')} />
          <Pills options={PRICE_UNITS.map((u) => ({ value: u, label: t('partner.perUnit', { unit: t(`partner.unit.${u}`) }) }))} value={d.priceUnit} onChange={(v) => set({ priceUnit: v })} />
          <Field label={t('partner.offerings')} value={d.offerings} onChangeText={(v) => set({ offerings: v })} multiline numberOfLines={3} placeholder={t('partner.offeringsPh')} hint={t('listing.oneLine')} />
          <Field label={t('partner.timings')} value={d.timings} onChangeText={(v) => set({ timings: v })} placeholder={t('partner.timingsPh')} />
        </Card>
      </Section>

      <Section title={t('partner.contactSection')}>
        <Card>
          <Field label={t('partner.contactName')} value={d.contactName} onChangeText={(v) => set({ contactName: v })} />
          <Field label={t('listing.contact')} prefix="+91" keyboardType="phone-pad" value={d.contactPhone} onChangeText={(v) => set({ contactPhone: v })} />
          <Field label={t('partner.city')} value={d.city} onChangeText={(v) => set({ city: v })} />
          <Field label={t('listing.locality')} value={d.locality} onChangeText={(v) => set({ locality: v })} placeholder="Indra Vihar" />
          <Field label={t('listing.map')} value={d.mapUrl} onChangeText={(v) => set({ mapUrl: v })} autoCapitalize="none" placeholder="https://maps.app.goo.gl/…" />
        </Card>
      </Section>

      <Section title={t('photos.title')}>
        <Card>
          <PhotoPicker value={d.photos} onChange={(photos) => setD((cur) => (cur ? { ...cur, photos } : cur))} uploadPath={`/partner/${id}/photos`} />
        </Card>
      </Section>

      <Button variant="brand" icon={Check} title={t('common.save')} onPress={() => save.mutate()} loading={save.isPending} />
    </Screen>
  );
}
