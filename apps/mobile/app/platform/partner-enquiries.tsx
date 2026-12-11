import type { EnquiryStatus } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { Inbox, MessageCircle, Phone } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { agoKey } from '../../src/features/remind';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { Avatar, Button, Card, Choice, EmptyState, ErrorBanner, Loading, Pill, Screen, T } from '../../src/ui';

interface Enquiry {
  id: string;
  name: string;
  phone: string;
  message: string | null;
  status: EnquiryStatus;
  createdAt: string;
  whatsappUrl: string;
}

/** Students who asked a partner (mess, tiffin…) on the website. */
export default function PartnerEnquiries() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const key = ['platform', 'enquiries', id] as const;
  const q = useQuery({ queryKey: key, queryFn: () => api<Enquiry[]>(`/partner/${id}/enquiries`), enabled: !!id });
  const update = useMutation({
    mutationFn: ({ eid, status }: { eid: string; status: EnquiryStatus }) => api(`/partner/enquiries/${eid}`, { method: 'PATCH', body: { status } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: ['platform', 'mine'] });
    },
  });

  if (q.isLoading) return <Screen edges={['bottom']}><Loading /></Screen>;
  const rows = q.data ?? [];
  return (
    <Screen edges={['bottom']}>
      {q.error ? <ErrorBanner message={errorMessage(t, q.error)} /> : null}
      {update.error ? <ErrorBanner message={errorMessage(t, update.error)} /> : null}
      {rows.length === 0 ? (
        <EmptyState icon={Inbox} title={t('enquiries.empty')} hint={t('partner.enquiriesEmptyHint')} />
      ) : (
        rows.map((e) => {
          const ago = agoKey(e.createdAt);
          return (
            <Card key={e.id} className="mb-3">
              <View className="flex-row items-center">
                <Avatar name={e.name} size={40} />
                <View className="ml-3 flex-1">
                  <T w="semibold" className="text-[15px]">
                    {e.name}
                  </T>
                  <T className="text-xs text-ink-muted">{t(ago.key, { count: ago.count })}</T>
                </View>
                {e.status === 'NEW' ? <Pill tone="notice" label={t('enquiries.status.NEW')} /> : null}
              </View>
              {e.message ? <T className="mt-2 text-[14px] text-ink-soft">“{e.message}”</T> : null}
              <View className="mt-3 flex-row gap-2">
                <View className="flex-1">
                  <Button variant="brand" size="md" icon={MessageCircle} title={t('enquiries.whatsapp')} onPress={() => void Linking.openURL(e.whatsappUrl)} />
                </View>
                <View className="flex-1">
                  <Button variant="secondary" size="md" icon={Phone} title={t('enquiries.call')} onPress={() => void Linking.openURL(`tel:${e.phone}`)} />
                </View>
              </View>
              <View className="mt-3">
                <Choice
                  options={(['NEW', 'CONTACTED', 'CLOSED'] as const).map((s) => ({ value: s, label: t(`enquiries.status.${s}`) }))}
                  value={e.status}
                  onChange={(status) => update.mutate({ eid: e.id, status })}
                />
              </View>
            </Card>
          );
        })
      )}
    </Screen>
  );
}
