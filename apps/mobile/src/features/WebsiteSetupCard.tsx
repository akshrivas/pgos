import type { ReviewStatus } from '@pgos/shared';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Check, Globe } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { api } from '../lib/api';
import { useAuth } from '../state/auth';
import { Button, Card, colors, IconTile, T } from '../ui';

interface ListingState {
  published: boolean;
  reviewStatus: ReviewStatus;
}

/**
 * Home card that walks a new owner to the website: rooms → page published → team approval.
 * Hidden once the PG is live. Shares its cache with the listing screen.
 */
export function WebsiteSetupCard({ propertyId, hasRooms }: { propertyId: string; hasRooms: boolean }) {
  const { t } = useTranslation();
  const orgId = useAuth((s) => s.currentOrgId);
  const q = useQuery({
    queryKey: ['org', orgId, 'listing', propertyId] as const,
    queryFn: () => api<ListingState>(`/properties/${propertyId}/listing`),
    enabled: !!orgId,
  });
  if (!q.data) return null;
  const { published, reviewStatus } = q.data;
  if (published && reviewStatus === 'APPROVED') return null;

  const rejected = published && (reviewStatus === 'REJECTED' || reviewStatus === 'SUSPENDED');
  const steps: { label: string; done: boolean; hint?: string; warn?: boolean }[] = [
    { label: t('webSetup.rooms'), done: hasRooms },
    { label: t('webSetup.page'), done: published, hint: published ? undefined : t('webSetup.pageHint') },
    {
      label: t('webSetup.review'),
      done: false,
      hint: rejected ? t('webSetup.rejected') : published ? t('webSetup.reviewHint') : undefined,
      warn: rejected,
    },
  ];
  const current = steps.findIndex((s) => !s.done);

  return (
    <Card className="mb-6">
      <View className="mb-4 flex-row items-center">
        <IconTile icon={Globe} tone="brand" size={44} />
        <View className="ml-3 flex-1">
          <T w="bold" className="text-[17px]">
            {t('webSetup.title')}
          </T>
          <T className="mt-0.5 text-[13px] text-ink-muted">{t('webSetup.subtitle')}</T>
        </View>
      </View>
      {steps.map((s, i) => {
        const active = i === current;
        return (
          <View key={i} className="mb-3 flex-row">
            <View
              className="mr-3 h-7 w-7 items-center justify-center rounded-full"
              style={{
                backgroundColor: s.done ? colors.brand.DEFAULT : active ? (s.warn ? colors.blocked.bg : colors.brand.soft) : colors.surface.sunken,
                borderWidth: active && !s.done ? 1.5 : 0,
                borderColor: s.warn ? colors.blocked.DEFAULT : colors.brand.DEFAULT,
              }}
            >
              {s.done ? (
                <Check size={15} color="#fff" strokeWidth={3} />
              ) : (
                <T w="bold" className="text-xs" style={{ color: active ? (s.warn ? colors.blocked.DEFAULT : colors.brand.DEFAULT) : colors.ink.faint }}>
                  {i + 1}
                </T>
              )}
            </View>
            <View className="flex-1 pt-1">
              <T w={active ? 'semibold' : 'medium'} className={`text-[15px] ${s.done ? 'text-ink-muted line-through' : active ? 'text-ink' : 'text-ink-muted'}`}>
                {s.label}
              </T>
              {s.hint && active ? <T className={`mt-0.5 text-[13px] ${s.warn ? 'text-blocked' : 'text-ink-muted'}`}>{s.hint}</T> : null}
            </View>
          </View>
        );
      })}
      {current === 0 ? (
        <Button variant="brand" title={t('webSetup.addRooms')} onPress={() => router.push('/add-rooms')} />
      ) : current === 1 || rejected ? (
        <Button variant="brand" icon={Globe} title={rejected ? t('webSetup.fix') : t('webSetup.fill')} onPress={() => router.push('/listing')} />
      ) : (
        <Button variant="secondary" title={t('webSetup.view')} onPress={() => router.push('/listing')} />
      )}
    </Card>
  );
}
