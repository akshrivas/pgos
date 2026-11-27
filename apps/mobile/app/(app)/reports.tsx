import { formatINR, shiftMonth, todayIST } from '@pgos/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ExternalLink, MessageCircle } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { PropertySwitcher } from '../../src/features/PropertySwitcher';
import { useSelectedProperty } from '../../src/features/queries';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import type { MonthlyReport } from '../../src/lib/types';
import { useAuth, useMembership } from '../../src/state/auth';
import { Button, Card, Choice, colors, ErrorBanner, Loading, Num, ProgressBar, Screen, Section, T } from '../../src/ui';

function monthName(m: string): string {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function Tile({ label, value, tone }: { label: string; value: number; tone?: 'good' | 'warn' }) {
  return (
    <View className="mb-4 w-1/2 pr-3">
      <T className="text-xs text-ink-muted">{label}</T>
      <Num className={`mt-1 text-[20px] ${tone === 'good' ? 'text-occupied' : tone === 'warn' ? 'text-notice' : ''}`}>{formatINR(value)}</Num>
    </View>
  );
}

function Bars({ rows, labelFor }: { rows: { key: string; amountPaise: number }[]; labelFor: (k: string) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.amountPaise));
  return (
    <Card>
      {rows.map((r, i) => (
        <View key={r.key} className={i ? 'mt-3' : ''}>
          <View className="mb-1.5 flex-row justify-between">
            <T w="medium" className="text-sm">
              {labelFor(r.key)}
            </T>
            <Num w="semibold" className="text-sm">
              {formatINR(r.amountPaise)}
            </Num>
          </View>
          <ProgressBar value={(r.amountPaise / max) * 100} height={6} />
        </View>
      ))}
    </Card>
  );
}

/** FR-9 reports with PDF sharing (FR-9.5). Managers see collections and dues only. */
export default function Reports() {
  const { t } = useTranslation();
  const orgId = useAuth((s) => s.currentOrgId);
  const membership = useMembership();
  const thisMonth = todayIST().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const { property, properties, isAll } = useSelectedProperty(true);
  const propertyId = isAll ? undefined : property?.id;
  const qs = `month=${month}${propertyId ? `&propertyId=${propertyId}` : ''}`;
  const report = useQuery({ queryKey: ['org', orgId, 'report', month, propertyId ?? 'all'], queryFn: () => api<MonthlyReport>(`/reports/monthly?${qs}`) });
  const occupancy = useQuery({
    queryKey: ['org', orgId, 'occupancy', propertyId ?? 'all'],
    queryFn: () => api<{ months: { month: string; occupancyPct: number }[] }>(`/reports/occupancy${propertyId ? `?propertyId=${propertyId}` : ''}`),
  });
  const pdf = useMutation({ mutationFn: () => api<{ url: string }>(`/reports/monthly/pdf-link?${qs}`) });
  const share = async (mode: 'wa' | 'open') => {
    const { url } = await pdf.mutateAsync();
    if (mode === 'open') return Linking.openURL(url);
    const text = t('reports.pdfMessage', { org: membership?.orgName ?? '', month: monthName(month), url });
    return Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`);
  };

  const r = report.data;
  return (
    <Screen edges={['bottom']}>
      <PropertySwitcher properties={properties} selectedId={isAll ? null : property?.id ?? null} allowAll />
      <Choice
        options={[
          { value: thisMonth, label: t('reports.thisMonth') },
          { value: shiftMonth(thisMonth, -1), label: t('reports.lastMonth') },
          { value: shiftMonth(thisMonth, -2), label: monthName(shiftMonth(thisMonth, -2)).split(' ')[0]! },
        ]}
        value={month}
        onChange={setMonth}
      />
      {report.isLoading ? (
        <Loading />
      ) : report.error || !r ? (
        <ErrorBanner message={errorMessage(t, report.error)} onRetry={() => report.refetch()} retryLabel={t('common.retry')} />
      ) : (
        <>
          <Card className="mb-6">
            <T w="semibold" className="mb-4 text-[15px]">
              {monthName(month)}
            </T>
            <View className="flex-row flex-wrap">
              <Tile label={t('reports.billed')} value={r.billedPaise} />
              <Tile label={t('reports.collected')} value={r.collectedPaise} tone="good" />
              <Tile label={t('reports.outstanding')} value={r.outstandingPaise} tone="warn" />
              {r.expensesPaise !== null ? <Tile label={t('reports.expenses')} value={r.expensesPaise} /> : null}
              {r.profitPaise !== null ? <Tile label={t('reports.profit')} value={r.profitPaise} tone="good" /> : null}
              <Tile label={t('reports.depositsHeld')} value={r.depositsHeldPaise} />
            </View>
            <T className="text-xs text-ink-faint">{t('reports.depositsNote')}</T>
          </Card>

          {r.collectedByMethod.length ? (
            <Section title={t('reports.byMethod')}>
              <Bars rows={r.collectedByMethod.map((m) => ({ key: m.method, amountPaise: m.amountPaise }))} labelFor={(k) => t(`pay.methods.${k}`)} />
            </Section>
          ) : null}
          {r.expensesByCategory?.length ? (
            <Section title={t('reports.byCategory')}>
              <Bars rows={r.expensesByCategory.map((c) => ({ key: c.category, amountPaise: c.amountPaise }))} labelFor={(k) => t(`expense.categories.${k}`)} />
            </Section>
          ) : null}

          <Section title={t('reports.occupancy')}>
            <Card>
              <View className="flex-row items-end justify-between">
                <Num className="text-[28px]">{r.occupancy.occupancyPct}%</Num>
                <T className="text-[13px] text-ink-muted">{t('reports.vacantNow', { count: r.occupancy.vacantBeds })}</T>
              </View>
              <T className="mb-3 mt-4 text-xs text-ink-muted">{t('reports.occupancyTrend')}</T>
              <View className="h-24 flex-row items-end gap-2">
                {(occupancy.data?.months ?? []).map((m) => (
                  <View key={m.month} className="flex-1 items-center">
                    <View className="w-full rounded-md" style={{ height: Math.max(4, (m.occupancyPct / 100) * 72), backgroundColor: m.month === month ? colors.brand.DEFAULT : colors.brand.tint }} />
                    <T className="mt-1 text-[10px] text-ink-muted">{monthName(m.month).slice(0, 3)}</T>
                  </View>
                ))}
              </View>
            </Card>
          </Section>

          {pdf.error ? <ErrorBanner message={errorMessage(t, pdf.error)} /> : null}
          <Button variant="brand" icon={MessageCircle} title={t('reports.sharePdf')} onPress={() => void share('wa')} loading={pdf.isPending} />
          <Button variant="secondary" icon={ExternalLink} title={t('reports.openPdf')} onPress={() => void share('open')} disabled={pdf.isPending} />
        </>
      )}
    </Screen>
  );
}
