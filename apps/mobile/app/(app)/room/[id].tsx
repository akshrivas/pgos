import { formatINR, parseRupees } from '@pgos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Bath, Check, Snowflake } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { keys, useRoomGrid } from '../../../src/features/queries';
import { BedTiles } from '../../../src/features/RoomSetup';
import { api } from '../../../src/lib/api';
import { errorMessage } from '../../../src/lib/errors';
import { useAuth } from '../../../src/state/auth';
import { Button, Card, Checkbox, colors, ErrorBanner, Field, Loading, Screen, T, tap } from '../../../src/ui';

const isAc = (a: string) => a.trim().toUpperCase() === 'AC';
const isBath = (a: string) => a.trim().toLowerCase() === 'attached bath';

/** FR-2.3 edit one room: beds, rent, floor, AC / attached bath. Rent changes apply to new tenants only. */
export default function EditRoom() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const { id, propertyId } = useLocalSearchParams<{ id: string; propertyId: string }>();
  const grid = useRoomGrid(propertyId);
  const room = grid.data?.rooms.find((r) => r.id === id);
  const [d, setD] = useState<{ beds: number; rent: string; wholeRoom: boolean; floor: string; ac: boolean; bath: boolean } | null>(null);
  const [rentError, setRentError] = useState<string>();

  useEffect(() => {
    if (!room || d) return;
    const rent = room.billingMode === 'ROOM' ? room.roomRentPaise : room.beds[0]?.bedRentPaise;
    setD({
      beds: room.sharing,
      rent: rent ? String(Math.round(rent / 100)) : '',
      wholeRoom: room.billingMode === 'ROOM',
      floor: room.floorLabel ?? '',
      ac: room.amenities.some(isAc),
      bath: room.amenities.some(isBath),
    });
  }, [room, d]);

  const save = useMutation({
    mutationFn: (body: object) => api(`/rooms/${id}`, { method: 'PATCH', body }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.grid(orgId, propertyId) });
      router.back();
    },
  });

  if (!room || !d) return <Screen edges={['bottom']}>{grid.error ? <ErrorBanner message={errorMessage(t, grid.error)} /> : <Loading />}</Screen>;

  const taken = room.beds.filter((b) => b.stay).length;
  const set = (patch: Partial<typeof d>) => setD({ ...d, ...patch });
  const submit = () => {
    const rentPaise = parseRupees(d.rent);
    if (!rentPaise || rentPaise <= 0) return setRentError(t('setup.err.SETUP_RENT'));
    setRentError(undefined);
    const others = room.amenities.filter((a) => !isAc(a) && !isBath(a));
    save.mutate({
      sharing: d.beds,
      billingMode: d.wholeRoom ? 'ROOM' : 'BED',
      ...(d.wholeRoom ? { roomRentPaise: rentPaise } : { bedRentPaise: rentPaise, roomRentPaise: null }),
      floorLabel: d.floor.trim() || null,
      amenities: [...others, ...(d.ac ? ['AC'] : []), ...(d.bath ? ['Attached bath'] : [])],
    });
  };

  const chip = (Icon: typeof Bath, label: string, on: boolean, onPress: () => void) => (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      onPress={() => {
        tap();
        onPress();
      }}
      className={`min-h-11 flex-row items-center rounded-full border px-4 ${on ? 'border-brand bg-brand-soft' : 'border-line-strong bg-surface'}`}
    >
      <Icon size={16} color={on ? colors.brand.DEFAULT : colors.ink.muted} />
      <T w="medium" className="ml-2 text-sm" style={{ color: on ? colors.brand.dark : colors.ink.soft }}>
        {label}
      </T>
    </Pressable>
  );

  return (
    <Screen edges={['bottom']}>
      <T w="bold" className="mb-1 text-[26px]">
        {t('setup.roomN', { number: room.number })}
      </T>
      <T className="mb-5 text-[13px] text-ink-muted">{t('setup.editHint')}</T>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}

      <Card className="mb-4">
        <T w="semibold" className="mb-2.5 text-[16px]">
          {t('setup.bedsPerRoom')}
        </T>
        <BedTiles value={d.beds} onChange={(n) => set({ beds: n })} />
        {taken > 0 ? <T className="mt-2 text-xs text-ink-muted">{t('setup.bedsInUse', { count: taken })}</T> : null}
      </Card>

      <Card className="mb-4">
        <Field
          label={d.wholeRoom ? t('setup.rentPerRoom') : t('setup.rentPerBed')}
          value={d.rent}
          onChangeText={(v) => set({ rent: v.replace(/[^0-9,]/g, '') })}
          keyboardType="number-pad"
          prefix="₹"
          error={rentError}
          hint={t('setup.rentChangeHint')}
        />
        <Checkbox checked={d.wholeRoom} onChange={(v) => set({ wholeRoom: v })} label={t('setup.wholeRoom')} />
      </Card>

      <Card className="mb-5">
        <T w="medium" className="mb-2 text-[13px] text-ink-soft">
          {t('setup.inThisRoom')}
        </T>
        <View className="mb-4 flex-row flex-wrap" style={{ gap: 8 }}>
          {chip(Snowflake, t('setup.ac'), d.ac, () => set({ ac: !d.ac }))}
          {chip(Bath, t('setup.bath'), d.bath, () => set({ bath: !d.bath }))}
        </View>
        <Field label={t('setup.floor')} value={d.floor} onChangeText={(v) => set({ floor: v })} />
      </Card>

      <Button variant="brand" icon={Check} title={t('common.save')} onPress={submit} loading={save.isPending} />
      {parseRupees(d.rent) ? (
        <T className="mt-1 text-center text-xs text-ink-muted">
          {formatINR(parseRupees(d.rent)!)} {d.wholeRoom ? t('setup.perRoom') : t('setup.perBed')}
        </T>
      ) : null}
    </Screen>
  );
}
