import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Smartphone } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { Button, Card, colors, ErrorBanner, T } from '../ui';

interface LinkStatus {
  connected: boolean;
  studentName: string | null;
  linkedAt: string | null;
  pending: boolean;
}

/**
 * "Send app link": a private WhatsApp link that connects this tenant / mess member / laundry customer
 * to their student account on the website, where they see their dues, receipts and more.
 * `path` is the API path of the record's student-link endpoint.
 */
export function StudentLinkCard({ path, lang, canManage = true }: { path: string; lang?: string; canManage?: boolean }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const key = ['student-link', path];
  const status = useQuery({ queryKey: key, queryFn: () => api<LinkStatus>(path) });
  const [confirming, setConfirming] = useState(false);
  const send = useMutation({
    mutationFn: () => api<{ whatsappUrl: string }>(`${path}${lang ? `?lang=${lang}` : ''}`, { method: 'POST' }),
    onSuccess: async (r) => {
      await Linking.openURL(r.whatsappUrl);
      await qc.invalidateQueries({ queryKey: key });
    },
  });
  const remove = useMutation({
    mutationFn: () => api<LinkStatus>(path, { method: 'DELETE' }),
    onSuccess: (r) => {
      setConfirming(false);
      qc.setQueryData(key, r);
    },
  });
  const s = status.data;
  const err = send.error ?? remove.error;

  return (
    <Card className="mb-5">
      <View className="flex-row items-center">
        <View className={`h-11 w-11 items-center justify-center rounded-xl ${s?.connected ? 'bg-occupied-bg' : 'bg-brand-soft'}`}>
          {s?.connected ? <CheckCircle2 size={22} color={colors.occupied.DEFAULT} /> : <Smartphone size={22} color={colors.brand.DEFAULT} />}
        </View>
        <View className="ml-3 flex-1">
          <T w="semibold" className="text-[15px]">
            {s?.connected ? t('studentLink.connected', { name: s.studentName ?? '' }) : t('studentLink.title')}
          </T>
          <T className="mt-0.5 text-[13px] text-ink-muted">{s?.connected ? t('studentLink.connectedHint') : s?.pending ? t('studentLink.pending') : t('studentLink.hint')}</T>
        </View>
      </View>
      {err ? <ErrorBanner message={errorMessage(t, err)} /> : null}
      {canManage ? (
        <View className="mt-3 gap-2">
          <Button size="md" variant={s?.connected ? 'secondary' : 'primary'} title={s?.connected ? t('studentLink.sendAgain') : t('studentLink.send')} loading={send.isPending} onPress={() => send.mutate()} />
          {s?.connected ? (
            <Button
              size="md"
              variant={confirming ? 'danger' : 'ghost'}
              title={confirming ? t('studentLink.disconnectConfirm') : t('studentLink.disconnect')}
              loading={remove.isPending}
              onPress={() => (confirming ? remove.mutate() : setConfirming(true))}
            />
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
