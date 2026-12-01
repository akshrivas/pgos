import { todayIST, type AttendanceStatus, type LocalDate } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, Check, MessageCircle } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, View } from 'react-native';
import { DateField } from '../../src/features/DateField';
import { PropertySwitcher } from '../../src/features/PropertySwitcher';
import { useSelectedProperty } from '../../src/features/queries';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { Avatar, Button, Card, colors, EmptyState, ErrorBanner, Loading, Pill, Screen, Section, T, tap } from '../../src/ui';

interface AttendanceRow {
  stayId: string;
  tenantId: string;
  tenantName: string;
  hasGuardian: boolean;
  roomNumber: string;
  bedLabel: string | null;
  status: AttendanceStatus | null;
  markedAt: string | null;
}
interface AttendanceDay {
  date: LocalDate;
  marked: boolean;
  counts: { total: number; present: number; absent: number; leave: number; unmarked: number };
  rows: AttendanceRow[];
}

const STATUSES: readonly AttendanceStatus[] = ['PRESENT', 'ABSENT', 'LEAVE'];
const TONE: Record<AttendanceStatus, { on: string; color: string }> = {
  PRESENT: { on: 'border-occupied bg-occupied-bg', color: colors.occupied.DEFAULT },
  ABSENT: { on: 'border-blocked bg-blocked-bg', color: colors.blocked.DEFAULT },
  LEAVE: { on: 'border-notice bg-notice-bg', color: colors.notice.DEFAULT },
};

/** Roll call: everyone starts as present; tap Absent or Leave for the few who are not, then save. */
export default function Attendance() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const { property, properties } = useSelectedProperty(false);
  const [date, setDate] = useState<LocalDate>(todayIST());
  const key = ['org', orgId, 'attendance', property?.id ?? '', date] as const;
  const day = useQuery({
    queryKey: key,
    queryFn: () => api<AttendanceDay>(`/attendance?propertyId=${property!.id}&date=${date}`),
    enabled: !!orgId && !!property,
  });
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!day.data) return;
    setMarks(Object.fromEntries(day.data.rows.map((r) => [r.stayId, r.status ?? 'PRESENT'])));
    setSaved(day.data.marked);
  }, [day.data]);

  const save = useMutation({
    mutationFn: () =>
      api<AttendanceDay>('/attendance', {
        method: 'PUT',
        body: { propertyId: property!.id, date, marks: Object.entries(marks).map(([stayId, status]) => ({ stayId, status })) },
      }),
    onSuccess: (data) => {
      qc.setQueryData(key, data);
      setSaved(true);
    },
  });

  const tellParent = useMutation({
    mutationFn: async (stayId: string) => {
      const msg = await api<{ url: string }>('/messages/compose', { method: 'POST', body: { kind: 'ABSENCE', stayId, to: 'GUARDIAN', date } });
      await Linking.openURL(msg.url);
      await api('/messages/log', { method: 'POST', body: { kind: 'ABSENCE', stayId } });
    },
  });

  const rows = day.data?.rows ?? [];
  const counts = useMemo(() => {
    const c = { PRESENT: 0, ABSENT: 0, LEAVE: 0 };
    for (const r of rows) c[marks[r.stayId] ?? 'PRESENT']++;
    return c;
  }, [rows, marks]);
  const dirty = rows.some((r) => (marks[r.stayId] ?? 'PRESENT') !== r.status);
  const absentees = saved ? rows.filter((r) => r.status === 'ABSENT') : [];

  return (
    <Screen edges={['bottom']}>
      {day.error ? <ErrorBanner message={errorMessage(t, day.error)} /> : null}
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      {tellParent.error ? <ErrorBanner message={errorMessage(t, tellParent.error)} /> : null}
      <PropertySwitcher properties={properties} selectedId={property?.id ?? null} allowAll={false} />
      <DateField label={t('attendance.date')} value={date} onChange={setDate} />

      {day.isLoading ? (
        <Loading />
      ) : rows.length === 0 ? (
        <EmptyState icon={CalendarCheck} title={t('attendance.empty')} hint={t('attendance.emptyHint')} />
      ) : (
        <>
          <Card className="mb-4">
            <View className="flex-row justify-between">
              {STATUSES.map((s) => (
                <View key={s} className="flex-1 items-center">
                  <T w="bold" className="text-2xl" style={{ color: TONE[s].color }}>
                    {counts[s]}
                  </T>
                  <T className="text-xs text-ink-muted">{t(`attendance.status.${s}`)}</T>
                </View>
              ))}
            </View>
            <T className="mt-3 text-center text-xs text-ink-muted">{saved && !dirty ? t('attendance.savedHint') : t('attendance.hint')}</T>
          </Card>

          {absentees.length ? (
            <Section title={t('attendance.absentees')}>
              <Card className="mb-2">
                {absentees.map((r) => (
                  <View key={r.stayId} className="flex-row items-center py-2">
                    <View className="flex-1">
                      <T w="semibold">{r.tenantName}</T>
                      <T className="text-xs text-ink-muted">{r.bedLabel ? `${r.roomNumber}-${r.bedLabel}` : r.roomNumber}</T>
                    </View>
                    {r.hasGuardian ? (
                      <Button variant="secondary" size="md" icon={MessageCircle} title={t('attendance.tellParent')} onPress={() => tellParent.mutate(r.stayId)} />
                    ) : (
                      <Pill tone="vacant" caps={false} label={t('attendance.noParent')} />
                    )}
                  </View>
                ))}
              </Card>
            </Section>
          ) : null}

          <Section title={t('attendance.everyone', { count: rows.length })}>
            <Card padded={false} className="mb-4">
              {rows.map((r, i) => {
                const current = marks[r.stayId] ?? 'PRESENT';
                return (
                  <View key={r.stayId} className={`flex-row items-center px-4 py-3 ${i < rows.length - 1 ? 'border-b border-line' : ''}`}>
                    <Avatar name={r.tenantName} size={36} />
                    <View className="ml-3 flex-1">
                      <T w="semibold" numberOfLines={1}>
                        {r.tenantName}
                      </T>
                      <T className="text-xs text-ink-muted">{r.bedLabel ? `${r.roomNumber}-${r.bedLabel}` : r.roomNumber}</T>
                    </View>
                    <View className="flex-row gap-1.5">
                      {STATUSES.map((s) => {
                        const on = current === s;
                        return (
                          <Pressable
                            key={s}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: on }}
                            accessibilityLabel={`${r.tenantName} ${t(`attendance.status.${s}`)}`}
                            onPress={() => {
                              tap();
                              setMarks((m) => ({ ...m, [r.stayId]: s }));
                            }}
                            className={`h-9 w-9 items-center justify-center rounded-full border ${on ? TONE[s].on : 'border-line-strong bg-surface'}`}
                          >
                            <T w="bold" className="text-[13px]" style={{ color: on ? TONE[s].color : colors.ink.faint }}>
                              {t(`attendance.short.${s}`)}
                            </T>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                );
              })}
            </Card>
          </Section>

          <Button
            variant="brand"
            icon={Check}
            title={counts.ABSENT ? t('attendance.saveWithAbsent', { count: counts.ABSENT }) : t('attendance.save')}
            onPress={() => save.mutate()}
            loading={save.isPending}
            disabled={saved && !dirty}
          />
        </>
      )}
    </Screen>
  );
}
