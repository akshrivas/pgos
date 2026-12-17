import { formatINR, numberRoomGroups, parseRupees, type RoomBulkCreateInput } from '@pgos/shared';
import { Bath, BedSingle, ChevronDown, ChevronUp, Minus, Plus, Snowflake, Trash2, type LucideIcon } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, TextInput, View } from 'react-native';
import { Card, Checkbox, colors, Field, Num, T, tap } from '../ui';

/**
 * Simple room setup (FR-2.2): "how many rooms, how many beds in each, what rent". Room numbers
 * count up by themselves (101, 102 …); a group with a different bed count gets its own card.
 */

export interface RoomGroupDraft {
  count: string;
  beds: number;
  rent: string;
  wholeRoom: boolean;
  floor: string;
  ac: boolean;
  bath: boolean;
  /** Restart numbering at this group ("201"); empty = continue from the group before. */
  start: string;
  open: boolean;
}

export const emptyGroup = (beds = 2): RoomGroupDraft => ({ count: '1', beds, rent: '', wholeRoom: false, floor: '', ac: false, bath: false, start: '', open: false });

export interface GroupErrors {
  count?: string;
  rent?: string;
  start?: string;
}

export interface GroupPlan {
  ranges: ({ from: string; to: string } | null)[];
  errors: GroupErrors[];
  inputs: RoomBulkCreateInput[] | null;
  rooms: number;
  beds: number;
}

const MAX_ROOMS = 200;

/** Numbers every group, checks it, and builds the API input once everything is filled. */
export function planGroups(groups: readonly RoomGroupDraft[], firstNumber: string): GroupPlan {
  let cursor = firstNumber;
  let rooms = 0;
  let beds = 0;
  const ranges: GroupPlan['ranges'] = [];
  const errors: GroupErrors[] = [];
  const inputs: RoomBulkCreateInput[] = [];
  for (const g of groups) {
    const e: GroupErrors = {};
    const count = Number(g.count);
    let range: { from: string; to: string } | null = null;
    if (!/^\d+$/.test(g.count.trim()) || count < 1 || count > MAX_ROOMS) e.count = 'SETUP_COUNT';
    else {
      try {
        const [r, next] = numberRoomGroups(cursor, [{ count, start: g.start }, { count: 1 }]);
        range = r!;
        cursor = next!.from;
        rooms += count;
        beds += count * g.beds;
      } catch {
        e.start = 'SETUP_NUMBER';
      }
    }
    const rentPaise = parseRupees(g.rent);
    if (rentPaise === null || rentPaise <= 0) e.rent = 'SETUP_RENT';
    ranges.push(range);
    errors.push(e);
    if (range && rentPaise && Object.keys(e).length === 0) {
      inputs.push({
        from: range.from,
        to: range.to,
        sharing: g.beds,
        billingMode: g.wholeRoom ? 'ROOM' : 'BED',
        rentPaise,
        floorLabel: g.floor.trim() || undefined,
        amenities: [...(g.ac ? ['AC'] : []), ...(g.bath ? ['Attached bath'] : [])],
      });
    }
  }
  return { ranges, errors, inputs: inputs.length === groups.length ? inputs : null, rooms, beds };
}

export function useCounts() {
  const { t } = useTranslation();
  return {
    beds: (n: number) => (n === 1 ? t('setup.oneBed') : t('setup.nBeds', { count: n })),
    rooms: (n: number) => (n === 1 ? t('setup.oneRoom') : t('setup.nRooms', { count: n })),
  };
}

/** A row of little bed icons: what "2 beds" looks like. */
export function BedIcons({ count, color, size = 22 }: { count: number; color: string; size?: number }) {
  return (
    <View className="flex-row flex-wrap items-center justify-center" style={{ maxWidth: size * 3 + 12, gap: 3 }}>
      {Array.from({ length: count }, (_, i) => (
        <BedSingle key={i} size={size} color={color} strokeWidth={2} />
      ))}
    </View>
  );
}

/** Pick 1–6 beds per room by tapping a tile that shows that many beds. */
export function BedTiles({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const counts = useCounts();
  return (
    <View className="flex-row flex-wrap" style={{ gap: 8 }}>
      {[1, 2, 3, 4, 5, 6].map((n) => {
        const on = n === value;
        return (
          <Pressable
            key={n}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={counts.beds(n)}
            onPress={() => {
              tap();
              onChange(n);
            }}
            className="items-center justify-center rounded-2xl"
            style={{
              width: '31.5%',
              minHeight: 96,
              paddingVertical: 10,
              borderWidth: on ? 2 : 1,
              borderColor: on ? colors.brand.DEFAULT : colors.line.strong,
              backgroundColor: on ? colors.brand.soft : colors.surface.DEFAULT,
            }}
          >
            <View style={{ minHeight: 50, justifyContent: 'center' }}>
              <BedIcons count={n} color={on ? colors.brand.DEFAULT : colors.ink.muted} />
            </View>
            <T w={on ? 'bold' : 'medium'} className="mt-1.5 text-[13px]" style={{ color: on ? colors.brand.dark : colors.ink.soft }}>
              {counts.beds(n)}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** − 10 + with a typeable number in the middle. */
export function Stepper({ value, onChange, label, error }: { value: string; onChange: (v: string) => void; label: string; error?: string }) {
  const n = Number(value) || 0;
  const btn = (Icon: LucideIcon, next: number, a11y: string, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      disabled={disabled}
      onPress={() => {
        tap();
        onChange(String(next));
      }}
      className={`h-14 w-14 items-center justify-center rounded-2xl ${disabled ? 'bg-surface-sunken' : 'bg-ink'}`}
    >
      <Icon size={22} color={disabled ? colors.ink.faint : '#fff'} strokeWidth={2.5} />
    </Pressable>
  );
  return (
    <View>
      <View className="flex-row items-center" style={{ gap: 10 }}>
        {btn(Minus, Math.max(1, n - 1), '−', n <= 1)}
        <View className={`h-14 flex-1 items-center justify-center rounded-2xl border bg-surface ${error ? 'border-blocked' : 'border-line-strong'}`}>
          <TextInput
            accessibilityLabel={label}
            value={value}
            onChangeText={(v) => onChange(v.replace(/[^0-9]/g, '').slice(0, 3))}
            keyboardType="number-pad"
            selectTextOnFocus
            className="w-full text-center text-[26px] text-ink"
            style={{ fontFamily: 'Inter_700Bold', outlineStyle: 'none' } as object}
          />
        </View>
        {btn(Plus, Math.min(MAX_ROOMS, n + 1), '+', n >= MAX_ROOMS)}
      </View>
      {error ? <T className="mt-1.5 text-[13px] text-blocked">{error}</T> : null}
    </View>
  );
}

function Question({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <View className="mb-5">
      <View className="mb-2.5 flex-row items-center">
        <View className="mr-2.5 h-6 w-6 items-center justify-center rounded-full bg-brand">
          <T w="bold" className="text-xs text-white">
            {n}
          </T>
        </View>
        <T w="semibold" className="text-[16px]">
          {title}
        </T>
      </View>
      {children}
    </View>
  );
}

function ToggleChip({ icon: Icon, label, on, onPress }: { icon: LucideIcon; label: string; on: boolean; onPress: () => void }) {
  return (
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
}

/** One room as it will look: number on top, its beds A, B, C below. */
function RoomPreview({ number, beds }: { number: string; beds: number }) {
  const { t } = useTranslation();
  return (
    <View className="rounded-2xl border border-dashed border-line-strong bg-surface-sunken p-3">
      <T w="semibold" className="mb-2 text-xs text-ink-muted">
        {t('setup.roomN', { number })}
      </T>
      <View className="flex-row flex-wrap" style={{ gap: 6 }}>
        {Array.from({ length: beds }, (_, i) => (
          <View key={i} className="flex-row items-center rounded-lg bg-surface px-2.5 py-1.5" style={{ borderWidth: 1, borderColor: colors.line.DEFAULT }}>
            <BedSingle size={14} color={colors.brand.DEFAULT} />
            <T w="bold" className="ml-1.5 text-xs">
              {String.fromCharCode(65 + i)}
            </T>
          </View>
        ))}
      </View>
    </View>
  );
}

export function RoomGroupCard({
  group,
  index,
  range,
  errors,
  showErrors,
  onChange,
  onRemove,
}: {
  group: RoomGroupDraft;
  index: number;
  range: { from: string; to: string } | null;
  errors: GroupErrors;
  showErrors: boolean;
  onChange: (g: RoomGroupDraft) => void;
  onRemove?: () => void;
}) {
  const { t } = useTranslation();
  const counts = useCounts();
  const set = <K extends keyof RoomGroupDraft>(k: K, v: RoomGroupDraft[K]) => onChange({ ...group, [k]: v });
  const err = (code?: string) => (showErrors && code ? t(`setup.err.${code}`) : undefined);
  const rentPaise = parseRupees(group.rent);
  const count = Number(group.count) || 0;

  return (
    <Card className="mb-4">
      <View className="mb-4 flex-row items-center justify-between">
        <View className="flex-1">
          <T w="bold" className="text-[17px]">
            {index === 0 ? t('setup.yourRooms') : t('setup.moreRooms', { beds: counts.beds(group.beds) })}
          </T>
          {range ? (
            <T className="mt-0.5 text-[13px] text-ink-muted">
              {range.from === range.to ? t('setup.roomN', { number: range.from }) : t('setup.roomsSpan', { from: range.from, to: range.to })}
            </T>
          ) : null}
        </View>
        {onRemove ? (
          <Pressable accessibilityLabel={t('common.remove')} onPress={onRemove} className="h-10 w-10 items-center justify-center rounded-full bg-blocked-bg">
            <Trash2 size={16} color={colors.blocked.DEFAULT} />
          </Pressable>
        ) : null}
      </View>

      <Question n={1} title={t('setup.howMany')}>
        <Stepper value={group.count} onChange={(v) => set('count', v)} label={t('setup.howMany')} error={err(errors.count)} />
      </Question>

      <Question n={2} title={t('setup.bedsPerRoom')}>
        <BedTiles value={group.beds} onChange={(n) => set('beds', n)} />
      </Question>

      <Question n={3} title={group.wholeRoom ? t('setup.rentPerRoom') : t('setup.rentPerBed')}>
        <Field
          label={group.wholeRoom ? t('setup.rentPerRoom') : t('setup.rentPerBed')}
          value={group.rent}
          onChangeText={(v) => set('rent', v.replace(/[^0-9,]/g, ''))}
          keyboardType="number-pad"
          prefix="₹"
          hideLabel
          error={err(errors.rent)}
          hint={t('setup.rentHint')}
        />
      </Question>

      {range && count > 0 ? (
        <View className="mb-4">
          <RoomPreview number={range.from} beds={group.beds} />
          <T w="medium" className="mt-2 text-[13px] text-ink-soft">
            {counts.rooms(count)} × {counts.beds(group.beds)} = <T w="bold">{counts.beds(count * group.beds)}</T>
            {rentPaise ? `  ·  ${formatINR(rentPaise)} ${group.wholeRoom ? t('setup.perRoom') : t('setup.perBed')}` : ''}
          </T>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        onPress={() => {
          tap();
          set('open', !group.open);
        }}
        className="min-h-11 flex-row items-center justify-between border-t border-line pt-3"
      >
        <T w="semibold" className="text-sm text-ink-soft">
          {t('setup.moreOptions')}
        </T>
        {group.open ? <ChevronUp size={18} color={colors.ink.muted} /> : <ChevronDown size={18} color={colors.ink.muted} />}
      </Pressable>
      {group.open ? (
        <View className="mt-3">
          <T w="medium" className="mb-2 text-[13px] text-ink-soft">
            {t('setup.inEveryRoom')}
          </T>
          <View className="mb-4 flex-row flex-wrap" style={{ gap: 8 }}>
            <ToggleChip icon={Snowflake} label={t('setup.ac')} on={group.ac} onPress={() => set('ac', !group.ac)} />
            <ToggleChip icon={Bath} label={t('setup.bath')} on={group.bath} onPress={() => set('bath', !group.bath)} />
          </View>
          <Field label={t('setup.floor')} value={group.floor} onChangeText={(v) => set('floor', v)} />
          <Field
            label={t('setup.firstNumber')}
            value={group.start}
            onChangeText={(v) => set('start', v.trim())}
            placeholder={range?.from}
            autoCapitalize="characters"
            hint={t('setup.firstNumberHint')}
            error={err(errors.start)}
          />
          <Checkbox checked={group.wholeRoom} onChange={(v) => set('wholeRoom', v)} label={t('setup.wholeRoom')} />
        </View>
      ) : null}
    </Card>
  );
}

/** Every group card, the "different beds" button and the running total. */
export function RoomSetup({
  groups,
  onChange,
  firstNumber,
  showErrors,
}: {
  groups: RoomGroupDraft[];
  onChange: (groups: RoomGroupDraft[]) => void;
  firstNumber: string;
  showErrors: boolean;
}) {
  const { t } = useTranslation();
  const counts = useCounts();
  const plan = planGroups(groups, firstNumber);
  const firstError = showErrors ? plan.errors.findIndex((e) => Object.keys(e).length > 0) : -1;
  return (
    <View>
      {groups.map((g, i) => (
        <RoomGroupCard
          key={i}
          group={g}
          index={i}
          range={plan.ranges[i] ?? null}
          errors={plan.errors[i] ?? {}}
          showErrors={showErrors}
          onChange={(next) => onChange(groups.map((x, j) => (j === i ? next : x)))}
          onRemove={groups.length > 1 ? () => onChange(groups.filter((_, j) => j !== i)) : undefined}
        />
      ))}
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          tap();
          const last = groups[groups.length - 1];
          onChange([...groups, emptyGroup(last && last.beds < 6 ? last.beds + 1 : 1)]);
        }}
        className="mb-5 flex-row items-center rounded-2xl border border-dashed border-brand bg-brand-soft px-4 py-4 active:opacity-70"
      >
        <View className="h-10 w-10 items-center justify-center rounded-full bg-brand">
          <Plus size={20} color="#fff" strokeWidth={2.5} />
        </View>
        <View className="ml-3 flex-1">
          <T w="semibold" className="text-[15px] text-brand-dark">
            {t('setup.addDifferent')}
          </T>
          <T className="mt-0.5 text-xs text-ink-muted">{t('setup.addDifferentHint')}</T>
        </View>
      </Pressable>

      <View className="mb-3 rounded-3xl bg-ink p-5">
        <T w="medium" className="text-[13px] text-white/60">
          {t('setup.total')}
        </T>
        <View className="mt-1 flex-row items-center">
          <BedSingle size={26} color="#6EE7B7" />
          <Num className="ml-2 text-[28px] text-white">
            {counts.rooms(plan.rooms)} · {counts.beds(plan.beds)}
          </Num>
        </View>
        {plan.ranges.map((r, i) =>
          r ? (
            <T key={i} className="mt-1.5 text-[13px] text-white/75">
              {r.from === r.to ? t('setup.roomN', { number: r.from }) : t('setup.roomsSpan', { from: r.from, to: r.to })} · {counts.beds(groups[i]!.beds)} {t('setup.each')}
            </T>
          ) : null,
        )}
      </View>
      {firstError >= 0 ? (
        <View className="mb-2 rounded-xl bg-blocked-bg p-3">
          <T w="medium" className="text-[13px] text-blocked">
            {t(`setup.err.${Object.values(plan.errors[firstError]!)[0]}`)}
            {groups.length > 1 ? ` (${firstError === 0 ? t('setup.yourRooms') : t('setup.moreRooms', { beds: counts.beds(groups[firstError]!.beds) })})` : ''}
          </T>
        </View>
      ) : null}
    </View>
  );
}
