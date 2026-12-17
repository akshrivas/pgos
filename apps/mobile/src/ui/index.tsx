import * as Haptics from 'expo-haptics';
import type { LucideIcon } from 'lucide-react-native';
import { AlertCircle, ChevronRight } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from './tokens';

/**
 * In-house component kit (FSD §3 UI): deep ink + emerald, Inter, Lucide icons.
 * Tap targets stay ≥ 44 pt and text scales with the system font (FSD §9).
 */

export { colors };
export type { LucideIcon };

// ── Typography ──────────────────────────────────────────────────────────────

const FAMILY = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;
export type Weight = keyof typeof FAMILY;

/** Text with Inter. Use `w` for weight; colour and size via className. */
export function T({ w = 'regular', style, className = '', ...rest }: TextProps & { w?: Weight; className?: string }) {
  return <Text {...rest} className={`text-ink ${className}`} style={[{ fontFamily: FAMILY[w] }, style]} />;
}

/** Money and counts: tabular figures so columns line up. */
export function Num({ style, ...rest }: TextProps & { w?: Weight; className?: string }) {
  return <T w="bold" {...rest} style={[{ fontVariant: ['tabular-nums'], letterSpacing: -0.5 }, style]} />;
}

export function tap(): void {
  if (Platform.OS !== 'web') void Haptics.selectionAsync();
}

// ── Layout ──────────────────────────────────────────────────────────────────

export function Screen({
  children,
  scroll = true,
  padded = true,
  edges = ['top'],
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: ('top' | 'bottom')[];
}) {
  const inner = <View className={padded ? 'px-5 pb-32 pt-2' : 'pb-32'}>{children}</View>;
  return (
    <SafeAreaView edges={edges} className="flex-1 bg-canvas">
      {scroll ? (
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {inner}
        </ScrollView>
      ) : (
        inner
      )}
    </SafeAreaView>
  );
}

/** Large page title with optional subtitle and a right-side action. */
export function Header({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View className="mb-5 mt-3 flex-row items-end justify-between">
      <View className="flex-1 pr-3">
        {subtitle ? <T className="mb-1 text-sm text-ink-muted">{subtitle}</T> : null}
        <T w="bold" className="text-[28px] leading-9" style={{ letterSpacing: -0.6 }}>
          {title}
        </T>
      </View>
      {right}
    </View>
  );
}

export function Section({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: ReactNode }) {
  return (
    <View className="mb-6">
      <View className="mb-3 flex-row items-center justify-between">
        <T w="semibold" className="text-[15px] text-ink">
          {title}
        </T>
        {action && onAction ? (
          <Pressable onPress={onAction} hitSlop={12} className="flex-row items-center">
            <T w="medium" className="text-sm text-brand">
              {action}
            </T>
            <ChevronRight size={16} color={colors.brand.DEFAULT} />
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function Card({ children, className = '', padded = true }: { children: ReactNode; className?: string; padded?: boolean }) {
  return (
    <View
      className={`rounded-2xl border border-line bg-surface ${padded ? 'p-4' : ''} ${className}`}
      style={{ shadowColor: '#0B1220', shadowOpacity: 0.04, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 1 }}
    >
      {children}
    </View>
  );
}

// ── Icons ───────────────────────────────────────────────────────────────────

const TONES = {
  brand: { bg: colors.brand.soft, fg: colors.brand.DEFAULT },
  ink: { bg: colors.surface.sunken, fg: colors.ink.soft },
  notice: { bg: colors.notice.bg, fg: colors.notice.DEFAULT },
  blocked: { bg: colors.blocked.bg, fg: colors.blocked.DEFAULT },
  info: { bg: colors.info.bg, fg: colors.info.DEFAULT },
} as const;
export type Tone = keyof typeof TONES;

/** Icon in a soft rounded tile. */
export function IconTile({ icon: Icon, tone = 'brand', size = 40 }: { icon: LucideIcon; tone?: Tone; size?: number }) {
  const t = TONES[tone];
  return (
    <View style={{ width: size, height: size, backgroundColor: t.bg, borderRadius: size * 0.32 }} className="items-center justify-center">
      <Icon size={size * 0.48} color={t.fg} strokeWidth={2} />
    </View>
  );
}

export function IconButton({ icon: Icon, onPress, label, tone = 'ink' }: { icon: LucideIcon; onPress: () => void; label: string; tone?: 'ink' | 'brand' }) {
  const brand = tone === 'brand';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress();
      }}
      className={`h-11 w-11 items-center justify-center rounded-full ${brand ? 'bg-brand active:bg-brand-dark' : 'border border-line bg-surface active:bg-surface-sunken'}`}
    >
      <Icon size={20} color={brand ? '#fff' : colors.ink.DEFAULT} strokeWidth={2} />
    </Pressable>
  );
}

// ── Buttons ─────────────────────────────────────────────────────────────────

type ButtonVariant = 'primary' | 'brand' | 'secondary' | 'ghost' | 'danger';

const BUTTON: Record<ButtonVariant, { box: string; text: string; icon: string }> = {
  primary: { box: 'bg-ink active:opacity-90', text: 'text-white', icon: '#FFFFFF' },
  brand: { box: 'bg-brand active:bg-brand-dark', text: 'text-white', icon: '#FFFFFF' },
  secondary: { box: 'border border-line-strong bg-surface active:bg-surface-sunken', text: 'text-ink', icon: colors.ink.DEFAULT },
  ghost: { box: 'bg-transparent active:bg-surface-sunken', text: 'text-ink-soft', icon: colors.ink.soft },
  danger: { box: 'border border-blocked/30 bg-blocked-bg active:opacity-90', text: 'text-blocked', icon: colors.blocked.DEFAULT },
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  icon: Icon,
  size = 'lg',
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: LucideIcon;
  size?: 'lg' | 'md';
}) {
  const style = BUTTON[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={
        inactive
          ? undefined
          : () => {
              tap();
              onPress?.();
            }
      }
      className={`my-1 flex-row items-center justify-center rounded-xl px-5 ${size === 'lg' ? 'min-h-[52px]' : 'min-h-11'} ${style.box} ${inactive ? 'opacity-40' : ''}`}
    >
      {loading ? (
        <Spinner color={style.icon} />
      ) : (
        <>
          {Icon ? <Icon size={18} color={style.icon} strokeWidth={2.2} style={{ marginRight: 8 }} /> : null}
          <T w="semibold" className={`text-[15px] ${style.text}`}>
            {title}
          </T>
        </>
      )}
    </Pressable>
  );
}

function Spinner({ color }: { color: string }) {
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 800, useNativeDriver: Platform.OS !== 'web' }));
    loop.start();
    return () => loop.stop();
  }, [spin]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <Animated.View
      style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2.5, borderColor: color, borderTopColor: 'transparent', transform: [{ rotate }] }}
    />
  );
}

// ── Inputs ──────────────────────────────────────────────────────────────────

export function Field({
  label,
  error,
  hint,
  prefix,
  hideLabel = false,
  ...input
}: TextInputProps & { label: string; error?: string; hint?: string; prefix?: string; hideLabel?: boolean }) {
  const [focused, setFocused] = useState(false);
  const border = error ? 'border-blocked' : focused ? 'border-ink' : 'border-line-strong';
  return (
    <View className="mb-4">
      {hideLabel ? null : (
        <T w="medium" className="mb-1.5 text-[13px] text-ink-soft">
          {label}
        </T>
      )}
      <View className={`min-h-[52px] flex-row items-center rounded-xl border bg-surface px-4 ${border}`}>
        {prefix ? (
          <View className="mr-3 border-r border-line pr-3">
            <T w="semibold" className="text-base text-ink">
              {prefix}
            </T>
          </View>
        ) : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.ink.faint}
          className="flex-1 py-3 text-base text-ink"
          style={{ fontFamily: FAMILY.medium, outlineStyle: 'none' } as object}
          {...input}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
        />
      </View>
      {error ? (
        <View className="mt-1.5 flex-row items-center">
          <AlertCircle size={14} color={colors.blocked.DEFAULT} />
          <T className="ml-1 text-[13px] text-blocked">{error}</T>
        </View>
      ) : hint ? (
        <T className="mt-1.5 text-xs text-ink-muted">{hint}</T>
      ) : null}
    </View>
  );
}

/** Six separate boxes over one hidden input, so paste and SMS autofill still work. */
export function OtpInput({ value, onChange, onSubmit, label }: { value: string; onChange: (v: string) => void; onSubmit?: () => void; label: string }) {
  const ref = useRef<TextInput>(null);
  const [focused, setFocused] = useState(true);
  return (
    <Pressable onPress={() => ref.current?.focus()} className="mb-4">
      <View className="flex-row justify-between">
        {Array.from({ length: 6 }, (_, i) => {
          const char = value[i] ?? '';
          const active = focused && (i === value.length || (i === 5 && value.length === 6));
          return (
            <View
              key={i}
              className={`h-14 w-[14.5%] items-center justify-center rounded-xl border bg-surface ${active ? 'border-ink' : char ? 'border-line-strong' : 'border-line'}`}
            >
              <Num className="text-2xl">{char}</Num>
            </View>
          );
        })}
      </View>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        value={value}
        onChangeText={(v) => onChange(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoComplete="sms-otp"
        textContentType="oneTimeCode"
        maxLength={6}
        autoFocus
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmitEditing={onSubmit}
        caretHidden
        style={{ position: 'absolute', opacity: 0.011, width: '100%', height: '100%' }}
      />
    </Pressable>
  );
}

/** Segmented control / chip choice. */
export function Choice<T extends string | number>({
  label,
  options,
  value,
  onChange,
  variant = 'segmented',
}: {
  label?: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  variant?: 'segmented' | 'chips';
}) {
  return (
    <View className="mb-4">
      {label ? (
        <T w="medium" className="mb-1.5 text-[13px] text-ink-soft">
          {label}
        </T>
      ) : null}
      {variant === 'segmented' ? (
        <View className="flex-row rounded-xl bg-surface-sunken p-1">
          {options.map((o) => {
            const selected = o.value === value;
            return (
              <Pressable
                key={String(o.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => {
                  tap();
                  onChange(o.value);
                }}
                className={`min-h-11 flex-1 items-center justify-center rounded-[10px] ${selected ? 'bg-surface' : ''}`}
                style={selected ? { shadowColor: '#0B1220', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 } : undefined}
              >
                <T w={selected ? 'semibold' : 'medium'} className={`text-sm ${selected ? 'text-ink' : 'text-ink-muted'}`}>
                  {o.label}
                </T>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View className="flex-row flex-wrap gap-2">
          {options.map((o) => {
            const selected = o.value === value;
            return (
              <Pressable
                key={String(o.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => {
                  tap();
                  onChange(o.value);
                }}
                className={`min-h-10 justify-center rounded-full border px-4 ${selected ? 'border-ink bg-ink' : 'border-line-strong bg-surface'}`}
              >
                <T w="medium" className={`text-sm ${selected ? 'text-white' : 'text-ink-soft'}`}>
                  {o.label}
                </T>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

// ── Display ─────────────────────────────────────────────────────────────────

const PILL = {
  brand: { bg: colors.brand.soft, fg: colors.brand.DEFAULT },
  occupied: { bg: colors.occupied.bg, fg: colors.occupied.DEFAULT },
  vacant: { bg: colors.vacant.bg, fg: colors.vacant.DEFAULT },
  notice: { bg: colors.notice.bg, fg: colors.notice.DEFAULT },
  blocked: { bg: colors.blocked.bg, fg: colors.blocked.DEFAULT },
  ink: { bg: colors.surface.sunken, fg: colors.ink.soft },
} as const;
export type PillTone = keyof typeof PILL;

export function Pill({ label, tone = 'ink', dot = false, caps = true }: { label: string; tone?: PillTone; dot?: boolean; caps?: boolean }) {
  const { bg, fg } = PILL[tone];
  return (
    <View style={{ backgroundColor: bg }} className="flex-row items-center self-start rounded-full px-2.5 py-1">
      {dot ? <View className="mr-1.5 h-1.5 w-1.5 rounded-full" style={{ backgroundColor: fg }} /> : null}
      <T w="semibold" className={`text-[11px] ${caps ? 'uppercase' : ''}`} style={{ letterSpacing: caps ? 0.4 : 0, color: fg }}>
        {label}
      </T>
    </View>
  );
}

export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join('') || '•';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2 }} className="items-center justify-center bg-ink">
      <T w="semibold" className="text-white" style={{ fontSize: size * 0.36 }}>
        {initials}
      </T>
    </View>
  );
}

export function ProgressBar({ value, tone = 'brand', height = 8 }: { value: number; tone?: 'brand' | 'light'; height?: number }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <View style={{ height, borderRadius: height }} className={tone === 'light' ? 'overflow-hidden bg-white/15' : 'overflow-hidden bg-surface-sunken'}>
      <View style={{ width: `${pct}%`, height, borderRadius: height }} className={tone === 'light' ? 'bg-white' : 'bg-brand'} />
    </View>
  );
}

export function EmptyState({
  title,
  hint,
  action,
  onAction,
  icon,
  tone = 'brand',
}: {
  title: string;
  hint?: string;
  action?: string;
  onAction?: () => void;
  icon: LucideIcon;
  tone?: Tone;
}) {
  return (
    <Card className="items-center px-6 py-10">
      <IconTile icon={icon} tone={tone} size={64} />
      <T w="semibold" className="mt-4 text-center text-lg">
        {title}
      </T>
      {hint ? <T className="mt-1.5 text-center text-sm leading-5 text-ink-muted">{hint}</T> : null}
      {action && onAction ? (
        <View className="mt-5 w-full">
          <Button title={action} onPress={onAction} />
        </View>
      ) : null}
    </Card>
  );
}

export function ErrorBanner({ message, onRetry, retryLabel }: { message: string; onRetry?: () => void; retryLabel?: string }) {
  return (
    <View className="mb-4 flex-row items-start rounded-xl border border-blocked/20 bg-blocked-bg p-3.5">
      <AlertCircle size={18} color={colors.blocked.DEFAULT} />
      <View className="ml-2.5 flex-1">
        <T w="medium" className="text-sm text-blocked">
          {message}
        </T>
        {onRetry ? (
          <Pressable onPress={onRetry} className="mt-1 min-h-8 justify-center">
            <T w="semibold" className="text-sm text-blocked underline">
              {retryLabel}
            </T>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Shimmering placeholder block. */
export function Skeleton({ height = 16, width = '100%', radius = 8 }: { height?: number; width?: number | `${number}%`; radius?: number }) {
  const pulse = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View style={{ height, width, borderRadius: radius, opacity: pulse, backgroundColor: colors.line.DEFAULT }} />;
}

export function Loading() {
  return (
    <View className="gap-3">
      <Skeleton height={96} radius={18} />
      <Skeleton height={96} radius={18} />
      <Skeleton height={96} radius={18} />
    </View>
  );
}

/** Grouped list in a card, iOS-settings style. */
export function ListGroup({ children }: { children: ReactNode }) {
  return (
    <Card padded={false} className="mb-6 overflow-hidden">
      {children}
    </Card>
  );
}

export function ListItem({
  icon,
  tone = 'ink',
  title,
  subtitle,
  onPress,
  right,
  last = false,
  destructive = false,
}: {
  icon?: LucideIcon;
  tone?: Tone;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: ReactNode;
  last?: boolean;
  destructive?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={
        onPress
          ? () => {
              tap();
              onPress();
            }
          : undefined
      }
      className="min-h-[60px] flex-row items-center px-4 active:bg-surface-sunken"
    >
      {icon ? (
        <View className="mr-3.5">
          <IconTile icon={icon} tone={destructive ? 'blocked' : tone} size={36} />
        </View>
      ) : null}
      <View className={`flex-1 flex-row items-center self-stretch py-3.5 ${last ? '' : 'border-b border-line'}`}>
        <View className="flex-1">
          <T w="medium" className={`text-[15px] ${destructive ? 'text-blocked' : 'text-ink'}`}>
            {title}
          </T>
          {subtitle ? <T className="mt-0.5 text-[13px] text-ink-muted">{subtitle}</T> : null}
        </View>
        {right ?? (onPress && !destructive ? <ChevronRight size={18} color={colors.ink.faint} /> : null)}
      </View>
    </Pressable>
  );
}

/** Small label/value pair for money summaries. */
export function Stat({ label, value, tone = 'default', light = false }: { label: string; value: string; tone?: 'default' | 'good' | 'warn'; light?: boolean }) {
  const color = light ? 'text-white' : tone === 'good' ? 'text-occupied' : tone === 'warn' ? 'text-notice' : 'text-ink';
  return (
    <View className="flex-1">
      <T w="medium" className={`text-xs ${light ? 'text-white/60' : 'text-ink-muted'}`}>
        {label}
      </T>
      <Num className={`mt-1 text-lg ${color}`}>{value}</Num>
    </View>
  );
}

/** Checkbox row (e.g. ID consent, FR-3.2). */
export function Checkbox({ checked, onChange, label, error }: { checked: boolean; onChange: (v: boolean) => void; label: string; error?: string }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={() => {
        tap();
        onChange(!checked);
      }}
      className="mb-4 flex-row items-start"
    >
      <View className={`mr-3 mt-0.5 h-6 w-6 items-center justify-center rounded-md border-2 ${checked ? 'border-ink bg-ink' : error ? 'border-blocked' : 'border-line-strong bg-surface'}`}>
        {checked ? <T w="bold" className="text-xs text-white">✓</T> : null}
      </View>
      <T className={`flex-1 text-[13px] leading-5 ${error ? 'text-blocked' : 'text-ink-soft'}`}>{label}</T>
    </Pressable>
  );
}
