import { formatINR } from '@pgos/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { BellRing, CheckCheck, ChevronRight, MessageCircle, Users } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useDues } from '../../src/features/queries';
import { sendReminder } from '../../src/features/remind';
import { useAuth } from '../../src/state/auth';
import { Avatar, Button, Card, EmptyState, IconTile, Loading, Num, ProgressBar, Screen, T } from '../../src/ui';

/** FR-10.2 "Remind all": walk through each due tenant (open WhatsApp, come back, next). */
export default function RemindAll() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const dues = useDues();
  const [list] = useState(() => dues.data ?? []);
  const items = list.length ? list : (dues.data ?? []);
  const [index, setIndex] = useState(0);
  const [sent, setSent] = useState(0);
  const [busy, setBusy] = useState(false);

  if (dues.isLoading) return <Screen edges={['bottom']}><Loading /></Screen>;
  if (index >= items.length) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState
          icon={CheckCheck}
          title={t('remind.finished')}
          hint={t('remind.finishedHint', { count: sent })}
          action={t('pay.done')}
          onAction={() => {
            void qc.invalidateQueries({ queryKey: ['org', orgId] });
            router.back();
          }}
        />
      </Screen>
    );
  }

  const d = items[index]!;
  const next = () => setIndex((i) => i + 1);
  return (
    <Screen edges={['bottom']}>
      <View className="mb-2 flex-row justify-between">
        <T w="medium" className="text-sm text-ink-muted">
          {t('remind.progress', { current: index + 1, total: items.length })}
        </T>
      </View>
      <View className="mb-6">
        <ProgressBar value={((index + 1) / items.length) * 100} />
      </View>
      <Card className="mb-6 items-center py-8">
        <Avatar name={d.tenantName} size={64} />
        <T w="bold" className="mt-3 text-xl">
          {d.tenantName}
        </T>
        <T className="text-sm text-ink-muted">{d.roomNumber ? `${d.roomNumber}${d.bedLabel ? `-${d.bedLabel}` : ''} · ${d.propertyName}` : d.propertyName}</T>
        <Num className="mt-4 text-[32px] text-notice">{formatINR(d.duesPaise)}</Num>
      </Card>
      <Button
        variant="brand"
        icon={MessageCircle}
        title={t('remind.open')}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await sendReminder(d.stayId);
            setSent((s) => s + 1);
            next();
          } finally {
            setBusy(false);
          }
        }}
      />
      {d.hasGuardian ? (
        <Button
          variant="secondary"
          icon={Users}
          title={t('remind.openParent')}
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            try {
              await sendReminder(d.stayId, 'GUARDIAN');
              setSent((s) => s + 1);
              next();
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : null}
      <Button variant="ghost" icon={ChevronRight} title={t('remind.skip')} onPress={next} />
      <View className="mt-6 items-center">
        <IconTile icon={BellRing} tone="ink" size={36} />
      </View>
    </Screen>
  );
}
