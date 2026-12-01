import { formatINR } from '@pgos/shared';
import { CloudOff, RefreshCw, Trash2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { discard, syncOutbox, useOutbox } from '../lib/outbox';
import { colors, T } from '../ui';

/** Shows entries saved offline (FSD §3) with a Sync now button; refused ones can be discarded. */
export function OutboxBanner() {
  const { t } = useTranslation();
  const entries = useOutbox((s) => s.entries);
  const syncing = useOutbox((s) => s.syncing);
  if (entries.length === 0) return null;
  const pending = entries.filter((e) => !e.failed);
  const failed = entries.filter((e) => e.failed);
  return (
    <View className="mb-5 rounded-2xl border border-notice/30 bg-notice-bg p-4">
      {pending.length ? (
        <View className="flex-row items-center">
          <CloudOff size={18} color={colors.notice.DEFAULT} />
          <T w="semibold" className="ml-2 flex-1 text-sm text-notice">
            {syncing ? t('offline.syncing') : t('offline.pending', { count: pending.length })}
          </T>
          <Pressable accessibilityRole="button" onPress={() => void syncOutbox()} hitSlop={8} className="flex-row items-center rounded-full bg-surface px-3 py-1.5">
            <RefreshCw size={14} color={colors.ink.DEFAULT} />
            <T w="semibold" className="ml-1.5 text-xs">
              {t('offline.syncNow')}
            </T>
          </Pressable>
        </View>
      ) : null}
      {pending.map((e) => (
        <T key={e.key} className="mt-1.5 text-[13px] text-ink-soft">
          {e.kind === 'payment' ? t('offline.payment', { name: e.label }) : t('offline.expense', { category: e.label })} · {formatINR(e.amountPaise)}
        </T>
      ))}
      {failed.length ? (
        <T w="semibold" className={`text-sm text-blocked ${pending.length ? 'mt-3' : ''}`}>
          {t('offline.failed', { count: failed.length })}
        </T>
      ) : null}
      {failed.map((e) => (
        <View key={e.key} className="mt-1.5 flex-row items-center">
          <T className="flex-1 text-[13px] text-ink-soft">
            {e.label} · {formatINR(e.amountPaise)} · {t(`errors.${e.failed!.code}`, { defaultValue: e.failed!.message })}
          </T>
          <Pressable accessibilityLabel={t('offline.discard')} onPress={() => discard(e.key)} hitSlop={8}>
            <Trash2 size={16} color={colors.blocked.DEFAULT} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}
