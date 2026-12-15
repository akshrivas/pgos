import { parseRupees, type PropertySettings } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { PropertySwitcher } from '../../src/features/PropertySwitcher';
import { useSelectedProperty } from '../../src/features/queries';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { useUi } from '../../src/state/ui';
import { Button, Card, Choice, ErrorBanner, Field, Loading, Screen, Section, T } from '../../src/ui';

const rupeesText = (p: number) => String(p / 100);
const int = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : NaN);

/** FSD §6: every rent rule is a property setting with a default (Owner only). */
export default function RentSettings() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ id?: string }>();
  const setPropertyId = useUi((s) => s.setPropertyId);
  useEffect(() => {
    if (params.id) setPropertyId(params.id);
  }, [params.id, setPropertyId]);
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const { property, properties } = useSelectedProperty(false);
  const [s, setS] = useState<PropertySettings | null>(null);
  // Text drafts for number fields, so typing is not fought by parsing.
  const [txt, setTxt] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!property) return;
    const p = property.settings;
    setS(p);
    setTxt({
      day: String(p.billingCycle.type === 'FIXED_DAY' ? p.billingCycle.day : 1),
      dueDays: String(p.dueDays),
      graceDays: String(p.graceDays),
      noticeDays: String(p.noticeDays),
      flat: p.lateFee.type === 'FLAT' ? rupeesText(p.lateFee.amountPaise) : '200',
      perDay: p.lateFee.type === 'PER_DAY' ? rupeesText(p.lateFee.perDayPaise) : '50',
      cap: p.lateFee.type === 'PER_DAY' ? rupeesText(p.lateFee.capPaise) : '500',
      depFixed: p.deposit.type === 'FIXED' ? rupeesText(p.deposit.amountPaise) : '5000',
      depMonths: p.deposit.type === 'MONTHS' ? String(p.deposit.months) : '1',
      fee: rupeesText(p.checkInFeePaise ?? 0),
      referral: rupeesText(p.referralRewardPaise ?? 0),
    });
  }, [property]);

  const save = useMutation({
    mutationFn: (settings: PropertySettings) => api(`/properties/${property!.id}/settings`, { method: 'PATCH', body: settings }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['org', orgId] });
      router.back();
    },
  });

  if (!s || !property) return <Screen edges={['bottom']}><Loading /></Screen>;
  const set = (patch: Partial<PropertySettings>) => setS({ ...s, ...patch });
  const tx = (k: string, v: string) => setTxt({ ...txt, [k]: v });

  // Invalid numbers become null in JSON; the server's shared schema rejects them with a clear error.
  const build = (): PropertySettings => {
    const day = int(txt.day ?? '');
    const out: PropertySettings = {
      ...s,
      billingCycle: s.billingCycle.type === 'FIXED_DAY' ? { type: 'FIXED_DAY', day } : { type: 'ANNIVERSARY' },
      dueDays: int(txt.dueDays ?? ''),
      graceDays: int(txt.graceDays ?? ''),
      noticeDays: int(txt.noticeDays ?? ''),
      lateFee:
        s.lateFee.type === 'FLAT'
          ? { type: 'FLAT', amountPaise: parseRupees(txt.flat ?? '') ?? NaN }
          : s.lateFee.type === 'PER_DAY'
            ? { type: 'PER_DAY', perDayPaise: parseRupees(txt.perDay ?? '') ?? NaN, capPaise: parseRupees(txt.cap ?? '') ?? NaN }
            : { type: 'OFF' },
      deposit:
        s.deposit.type === 'FIXED'
          ? { type: 'FIXED', amountPaise: parseRupees(txt.depFixed ?? '') ?? NaN }
          : s.deposit.type === 'MONTHS'
            ? { type: 'MONTHS', months: int(txt.depMonths ?? '') }
            : { type: 'NONE' },
      checkInFeePaise: (txt.fee ?? '').trim() ? (parseRupees(txt.fee ?? '') ?? NaN) : 0,
      referralRewardPaise: (txt.referral ?? '').trim() ? (parseRupees(txt.referral ?? '') ?? NaN) : 0,
    };
    return out;
  };

  return (
    <Screen edges={['bottom']}>
      <PropertySwitcher properties={properties} selectedId={property.id} allowAll={false} />
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}

      <Section title={t('rules.billing')}>
        <Card>
          <Choice
            label={t('rules.cycle')}
            options={[
              { value: 'ANNIVERSARY' as const, label: t('rules.anniversary') },
              { value: 'FIXED_DAY' as const, label: t('rules.fixedDay') },
            ]}
            value={s.billingCycle.type}
            onChange={(v) => set({ billingCycle: v === 'FIXED_DAY' ? { type: 'FIXED_DAY', day: int(txt.day ?? '1') || 1 } : { type: 'ANNIVERSARY' } })}
          />
          {s.billingCycle.type === 'FIXED_DAY' ? (
            <>
              <Field label={t('rules.day')} keyboardType="number-pad" value={txt.day} onChangeText={(v) => tx('day', v)} />
              <Choice
                label={t('rules.firstMonth')}
                options={[
                  { value: 'PRORATE' as const, label: t('rules.prorate') },
                  { value: 'FULL' as const, label: t('rules.fullMonth') },
                ]}
                value={s.firstMonthFixedDay}
                onChange={(v) => set({ firstMonthFixedDay: v })}
              />
            </>
          ) : null}
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Field label={t('rules.dueDays')} keyboardType="number-pad" value={txt.dueDays} onChangeText={(v) => tx('dueDays', v)} />
            </View>
            <View className="flex-1">
              <Field label={t('rules.graceDays')} keyboardType="number-pad" value={txt.graceDays} onChangeText={(v) => tx('graceDays', v)} />
            </View>
          </View>
        </Card>
      </Section>

      <Section title={t('rules.lateFee')}>
        <Card>
          <Choice
            options={[
              { value: 'OFF' as const, label: t('rules.lateOff') },
              { value: 'FLAT' as const, label: t('rules.lateFlat') },
              { value: 'PER_DAY' as const, label: t('rules.latePerDay') },
            ]}
            value={s.lateFee.type}
            onChange={(v) =>
              set({ lateFee: v === 'FLAT' ? { type: 'FLAT', amountPaise: 1 } : v === 'PER_DAY' ? { type: 'PER_DAY', perDayPaise: 1, capPaise: 1 } : { type: 'OFF' } })
            }
          />
          {s.lateFee.type === 'FLAT' ? <Field label={t('rules.lateAmount')} prefix="₹" keyboardType="number-pad" value={txt.flat} onChangeText={(v) => tx('flat', v)} /> : null}
          {s.lateFee.type === 'PER_DAY' ? (
            <View className="flex-row gap-3">
              <View className="flex-1">
                <Field label={t('rules.perDay')} prefix="₹" keyboardType="number-pad" value={txt.perDay} onChangeText={(v) => tx('perDay', v)} />
              </View>
              <View className="flex-1">
                <Field label={t('rules.cap')} prefix="₹" keyboardType="number-pad" value={txt.cap} onChangeText={(v) => tx('cap', v)} />
              </View>
            </View>
          ) : null}
        </Card>
      </Section>

      <Section title={t('rules.deposit')}>
        <Card>
          <Choice
            options={[
              { value: 'NONE' as const, label: t('rules.depositNone') },
              { value: 'FIXED' as const, label: t('rules.depositFixed') },
              { value: 'MONTHS' as const, label: t('rules.depositMonths') },
            ]}
            value={s.deposit.type}
            onChange={(v) => set({ deposit: v === 'FIXED' ? { type: 'FIXED', amountPaise: 1 } : v === 'MONTHS' ? { type: 'MONTHS', months: 1 } : { type: 'NONE' } })}
          />
          {s.deposit.type === 'FIXED' ? <Field label={t('rules.depositAmount')} prefix="₹" keyboardType="number-pad" value={txt.depFixed} onChangeText={(v) => tx('depFixed', v)} /> : null}
          {s.deposit.type === 'MONTHS' ? (
            <Choice
              label={t('rules.months')}
              options={['1', '2', '3'].map((m) => ({ value: m, label: m }))}
              value={txt.depMonths ?? '1'}
              onChange={(v) => tx('depMonths', v)}
            />
          ) : null}
        </Card>
      </Section>

      <Section title={t('rules.checkInFee')}>
        <Card>
          <Field label={t('rules.checkInFeeAmount')} prefix="₹" keyboardType="number-pad" value={txt.fee} onChangeText={(v) => tx('fee', v)} />
          <T className="-mt-2 text-xs text-ink-muted">{t('rules.checkInFeeHint')}</T>
        </Card>
      </Section>

      <Section title={t('rules.referral')}>
        <Card>
          <Field label={t('rules.referralAmount')} prefix="₹" keyboardType="number-pad" value={txt.referral} onChangeText={(v) => tx('referral', v)} />
          <T className="-mt-2 text-xs text-ink-muted">{t('rules.referralHint')}</T>
        </Card>
      </Section>

      <Section title={t('rules.leaving')}>
        <Card>
          <Field label={t('rules.noticeDays')} keyboardType="number-pad" value={txt.noticeDays} onChangeText={(v) => tx('noticeDays', v)} />
          <Choice
            label={t('rules.shortNotice')}
            options={[
              { value: 'DEDUCT' as const, label: t('rules.deduct') },
              { value: 'IGNORE' as const, label: t('rules.ignore') },
            ]}
            value={s.shortNotice}
            onChange={(v) => set({ shortNotice: v })}
          />
          <Choice
            label={t('rules.midPeriod')}
            options={[
              { value: 'NO_REFUND' as const, label: t('rules.noRefund') },
              { value: 'PRORATE' as const, label: t('rules.prorateRefund') },
            ]}
            value={s.leavingMidPeriod}
            onChange={(v) => set({ leavingMidPeriod: v })}
          />
        </Card>
      </Section>

      <T className="mb-3 text-center text-xs text-ink-muted">{t('rules.appliesNext')}</T>
      <Button
        variant="brand"
        icon={Check}
        title={t('rules.save')}
        loading={save.isPending}
        onPress={() => save.mutate(build())}
      />
    </Screen>
  );
}
