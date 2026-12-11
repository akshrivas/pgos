import { formatINR, formatKg, kgToGrams, type LaundryUnit } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { laundryKey, laundryPath, type LaundryHome, type LaundryPlanRow, type LaundryServiceRow } from '../../src/features/laundry';
import { rupeesToPaise } from '../../src/features/mess';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { Button, Card, Checkbox, Choice, ErrorBanner, Field, Loading, Pill, Screen, Section, T, tap } from '../../src/ui';

interface ServiceDraft {
  id: string | null;
  name: string;
  unit: LaundryUnit;
  price: string;
  active: boolean;
}
interface PlanDraft {
  id: string | null;
  name: string;
  price: string;
  kg: string;
  active: boolean;
}

/** Price list, monthly plans and the UPI ID (LD-1). */
export default function LaundryPricesScreen() {
  const { t } = useTranslation();
  const { pid } = useLocalSearchParams<{ pid: string }>();
  const qc = useQueryClient();
  const services = useQuery({ queryKey: laundryKey(pid, 'services'), queryFn: () => api<LaundryServiceRow[]>(laundryPath(pid, '/services')) });
  const plans = useQuery({ queryKey: laundryKey(pid, 'plans'), queryFn: () => api<LaundryPlanRow[]>(laundryPath(pid, '/plans')) });
  const home = useQuery({ queryKey: laundryKey(pid, 'home'), queryFn: () => api<LaundryHome>(laundryPath(pid, '/home')) });
  const [sd, setSd] = useState<ServiceDraft | null>(null);
  const [pd, setPd] = useState<PlanDraft | null>(null);
  const [upi, setUpi] = useState<string | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['laundry', pid] });

  const saveService = useMutation({
    mutationFn: (x: ServiceDraft) => api(laundryPath(pid, x.id ? `/services/${x.id}` : '/services'), { method: x.id ? 'PUT' : 'POST', body: { name: x.name, unit: x.unit, pricePaise: rupeesToPaise(x.price), active: x.active } }),
    onSuccess: () => {
      setSd(null);
      refresh();
    },
  });
  const savePlan = useMutation({
    mutationFn: (x: PlanDraft) => api(laundryPath(pid, x.id ? `/plans/${x.id}` : '/plans'), { method: x.id ? 'PUT' : 'POST', body: { name: x.name, pricePaise: rupeesToPaise(x.price), quotaGrams: kgToGrams(x.kg), active: x.active } }),
    onSuccess: () => {
      setPd(null);
      refresh();
    },
  });
  const saveUpi = useMutation({
    mutationFn: (v: string) => api(laundryPath(pid, '/settings'), { method: 'PUT', body: { upiId: v } }),
    onSuccess: () => {
      setUpi(null);
      refresh();
    },
  });

  if (services.isLoading || plans.isLoading) return <Loading />;
  const upiValue = upi ?? home.data?.upiId ?? '';

  const serviceEditor = sd ? (
    <Card className="mb-3">
      <Field label={t('laundry.serviceName')} value={sd.name} onChangeText={(name) => setSd({ ...sd, name })} placeholder={t('laundry.serviceNamePlaceholder')} />
      <Choice
        label={t('laundry.chargeBy')}
        options={[
          { value: 'KG' as const, label: t('laundry.byKg') },
          { value: 'PIECE' as const, label: t('laundry.byPiece') },
        ]}
        value={sd.unit}
        onChange={(unit) => setSd({ ...sd, unit })}
      />
      <Field label={sd.unit === 'KG' ? t('laundry.pricePerKg') : t('laundry.pricePerPiece')} value={sd.price} onChangeText={(price) => setSd({ ...sd, price })} keyboardType="number-pad" prefix="₹" />
      {sd.id ? <Checkbox checked={sd.active} onChange={(active) => setSd({ ...sd, active })} label={t('laundry.serviceActive')} /> : null}
      {saveService.error ? <ErrorBanner message={errorMessage(t, saveService.error)} /> : null}
      <Button title={t('common.save')} disabled={sd.name.trim().length < 2 || !rupeesToPaise(sd.price)} loading={saveService.isPending} onPress={() => saveService.mutate(sd)} />
      <Button variant="ghost" title={t('common.cancel')} onPress={() => setSd(null)} />
    </Card>
  ) : null;

  const planEditor = pd ? (
    <Card className="mb-3">
      <Field label={t('mess.planName')} value={pd.name} onChangeText={(name) => setPd({ ...pd, name })} placeholder={t('laundry.planNamePlaceholder')} />
      <Field label={t('laundry.kgPerMonth')} value={pd.kg} onChangeText={(kg) => setPd({ ...pd, kg })} keyboardType="decimal-pad" hint={t('laundry.kgPerMonthHint')} />
      <Field label={t('mess.monthPrice')} value={pd.price} onChangeText={(price) => setPd({ ...pd, price })} keyboardType="number-pad" prefix="₹" />
      {pd.id ? <Checkbox checked={pd.active} onChange={(active) => setPd({ ...pd, active })} label={t('mess.planActive')} /> : null}
      {savePlan.error ? <ErrorBanner message={errorMessage(t, savePlan.error)} /> : null}
      <Button title={t('common.save')} disabled={pd.name.trim().length < 2 || !rupeesToPaise(pd.price) || (kgToGrams(pd.kg) ?? 0) < 1000} loading={savePlan.isPending} onPress={() => savePlan.mutate(pd)} />
      <Button variant="ghost" title={t('common.cancel')} onPress={() => setPd(null)} />
    </Card>
  ) : null;

  return (
    <Screen edges={['bottom']}>
      {services.error ? <ErrorBanner message={errorMessage(t, services.error)} onRetry={() => void services.refetch()} /> : null}
      <Section title={t('laundry.priceList')}>
        {(services.data ?? []).map((s) =>
          sd?.id === s.id ? (
            <View key={s.id}>{serviceEditor}</View>
          ) : (
            <Pressable
              key={s.id}
              onPress={() => {
                tap();
                setPd(null);
                setSd({ id: s.id, name: s.name, unit: s.unit, price: String(s.pricePaise / 100), active: s.active });
              }}
            >
              <Card className={`mb-2 flex-row items-center ${s.active ? '' : 'opacity-60'}`}>
                <T w="semibold" className="flex-1 text-[15px]">
                  {s.name}
                </T>
                {!s.active ? <Pill tone="notice" caps={false} label={t('mess.planOff')} /> : null}
                <T w="bold" className="ml-2 text-[16px]">
                  {formatINR(s.pricePaise)}
                  <T className="text-[13px] text-ink-muted"> / {t(`laundry.unit${s.unit}`)}</T>
                </T>
              </Card>
            </Pressable>
          ),
        )}
        {sd && !sd.id ? serviceEditor : null}
        {!sd ? <Button variant="secondary" icon={Plus} title={t('laundry.addService')} onPress={() => setSd({ id: null, name: '', unit: 'KG', price: '', active: true })} /> : null}
      </Section>

      <Section title={t('laundry.plansTitle')}>
        <T className="-mt-1 mb-3 text-[12px] leading-5 text-ink-muted">{t('laundry.plansExplain')}</T>
        {(plans.data ?? []).map((p) =>
          pd?.id === p.id ? (
            <View key={p.id}>{planEditor}</View>
          ) : (
            <Pressable
              key={p.id}
              onPress={() => {
                tap();
                setSd(null);
                setPd({ id: p.id, name: p.name, price: String(p.pricePaise / 100), kg: String(p.quotaGrams / 1000), active: p.active });
              }}
            >
              <Card className={`mb-2 ${p.active ? '' : 'opacity-60'}`}>
                <View className="flex-row items-center">
                  <View className="flex-1">
                    <T w="semibold" className="text-[15px]">
                      {p.name}
                    </T>
                    <T className="text-[12px] text-ink-muted">{t('laundry.kgMonth', { kg: formatKg(p.quotaGrams) })}</T>
                  </View>
                  <T w="bold" className="text-[16px]">
                    {formatINR(p.pricePaise)}
                  </T>
                </View>
                <View className="mt-2 flex-row gap-2">
                  <Pill tone="ink" caps={false} label={t('laundry.planCustomers', { count: p.customers ?? 0 })} />
                  {!p.active ? <Pill tone="notice" caps={false} label={t('mess.planOff')} /> : null}
                </View>
              </Card>
            </Pressable>
          ),
        )}
        {pd && !pd.id ? planEditor : null}
        {!pd ? <Button variant="secondary" icon={Plus} title={t('mess.addPlan')} onPress={() => setPd({ id: null, name: '', price: '', kg: '12', active: true })} /> : null}
      </Section>

      <Section title={t('mess.upiTitle')}>
        <Card>
          <Field label={t('mess.upiId')} value={upiValue} onChangeText={setUpi} autoCapitalize="none" placeholder="name@upi" hint={t('mess.upiHint')} />
          {saveUpi.error ? <ErrorBanner message={errorMessage(t, saveUpi.error)} /> : null}
          <Button size="md" variant="secondary" title={t('common.save')} disabled={upi === null} loading={saveUpi.isPending} onPress={() => saveUpi.mutate(upiValue.trim())} />
        </Card>
      </Section>
    </Screen>
  );
}
