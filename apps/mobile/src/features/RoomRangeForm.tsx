import { parseRupees, roomBulkCreateSchema, type BillingMode, type RoomBulkCreateInput } from '@pgos/shared';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Choice, Field } from '../ui';

/** Draft of one FR-2.2 range as the user types it (strings, so drafts survive app restarts). */
export interface RoomRangeDraft {
  from: string;
  to: string;
  sharing: number;
  billingMode: BillingMode;
  rent: string;
  floorLabel: string;
  amenities: string;
}

export const emptyRange = (): RoomRangeDraft => ({ from: '', to: '', sharing: 2, billingMode: 'BED', rent: '', floorLabel: '', amenities: '' });

/** Convert a draft to the shared API schema; returns the field errors as i18n codes. */
export function toBulkInput(d: RoomRangeDraft): { value?: RoomBulkCreateInput; errors: Partial<Record<keyof RoomRangeDraft, string>> } {
  const errors: Partial<Record<keyof RoomRangeDraft, string>> = {};
  if (!d.from.trim()) errors.from = 'REQUIRED';
  const rentPaise = parseRupees(d.rent);
  if (rentPaise === null || rentPaise <= 0) errors.rent = 'AMOUNT_INVALID';
  if (Object.keys(errors).length) return { errors };
  const parsed = roomBulkCreateSchema.safeParse({
    from: d.from.trim(),
    to: (d.to.trim() || d.from).trim(),
    sharing: d.sharing,
    billingMode: d.billingMode,
    rentPaise,
    floorLabel: d.floorLabel.trim() || undefined,
    amenities: d.amenities.split(',').map((a) => a.trim()).filter(Boolean),
  });
  if (!parsed.success) return { errors: { from: 'VALIDATION_FAILED' } };
  return { value: parsed.data, errors };
}

export function RoomRangeForm({
  value,
  onChange,
  errors = {},
  translateError,
}: {
  value: RoomRangeDraft;
  onChange: (next: RoomRangeDraft) => void;
  errors?: Partial<Record<keyof RoomRangeDraft, string>>;
  translateError: (code: string | undefined) => string | undefined;
}) {
  const { t } = useTranslation();
  const set = <K extends keyof RoomRangeDraft>(k: K, v: RoomRangeDraft[K]) => onChange({ ...value, [k]: v });
  return (
    <View>
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Field label={t('rooms.from')} value={value.from} onChangeText={(v) => set('from', v)} placeholder="101" error={translateError(errors.from)} />
        </View>
        <View className="flex-1">
          <Field label={t('rooms.to')} value={value.to} onChangeText={(v) => set('to', v)} placeholder="110" />
        </View>
      </View>
      <Choice
        label={t('rooms.sharing')}
        options={[1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: String(n) }))}
        value={value.sharing}
        onChange={(v) => set('sharing', v)}
      />
      <Choice
        label={t('rooms.billingMode')}
        options={[
          { value: 'BED' as const, label: t('rooms.billingBED') },
          { value: 'ROOM' as const, label: t('rooms.billingROOM') },
        ]}
        value={value.billingMode}
        onChange={(v) => set('billingMode', v)}
      />
      <Field
        label={value.billingMode === 'BED' ? t('rooms.rentPerBed') : t('rooms.rentPerRoom')}
        value={value.rent}
        onChangeText={(v) => set('rent', v)}
        keyboardType="number-pad"
        placeholder="7,000"
        prefix="₹"
        error={translateError(errors.rent)}
      />
      <Field label={t('rooms.floor')} value={value.floorLabel} onChangeText={(v) => set('floorLabel', v)} placeholder="1st" />
      <Field label={t('rooms.amenities')} value={value.amenities} onChangeText={(v) => set('amenities', v)} placeholder="AC, Attached bath" />
    </View>
  );
}
