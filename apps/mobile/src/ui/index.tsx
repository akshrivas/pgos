import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View, type TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

/**
 * Small in-house component kit (FSD §3 UI). Tap targets are at least 44 pt
 * (min-h-12 = 48) and text scales with the system font size (FSD §9).
 */

export function Screen({ children, scroll = true, padded = true }: { children: ReactNode; scroll?: boolean; padded?: boolean }) {
  const inner = <View className={padded ? 'px-4 pb-28 pt-2' : 'pb-28'}>{children}</View>;
  return (
    <SafeAreaView edges={['top']} className="flex-1 bg-surface-subtle">
      {scroll ? <ScrollView keyboardShouldPersistTaps="handled">{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return <Text className="mb-3 mt-2 text-2xl font-bold text-ink">{children}</Text>;
}

export function Subtitle({ children }: { children: ReactNode }) {
  return <Text className="mb-2 mt-4 text-sm font-semibold uppercase tracking-wide text-ink-muted">{children}</Text>;
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text className="text-sm text-ink-muted">{children}</Text>;
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <View className={`mb-3 rounded-2xl border border-surface-line bg-surface p-4 ${className}`}>{children}</View>;
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const BUTTON: Record<ButtonVariant, { box: string; text: string }> = {
  primary: { box: 'bg-brand active:bg-brand-dark', text: 'text-white' },
  secondary: { box: 'border border-brand bg-surface', text: 'text-brand' },
  ghost: { box: 'bg-transparent', text: 'text-brand' },
  danger: { box: 'border border-blocked bg-surface', text: 'text-blocked' },
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: ComponentProps<typeof Ionicons>['name'];
}) {
  const style = BUTTON[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      onPress={inactive ? undefined : onPress}
      className={`my-1 min-h-12 flex-row items-center justify-center rounded-xl px-4 ${style.box} ${inactive ? 'opacity-50' : ''}`}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? '#fff' : '#0F766E'} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={18} color={variant === 'primary' ? '#fff' : '#0F766E'} style={{ marginRight: 6 }} /> : null}
          <Text className={`text-base font-semibold ${style.text}`}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Field({ label, error, hint, ...input }: TextInputProps & { label: string; error?: string; hint?: string }) {
  return (
    <View className="mb-3">
      <Text className="mb-1 text-sm font-medium text-ink">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#9CA3AF"
        className={`min-h-12 rounded-xl border bg-surface px-3 text-base text-ink ${error ? 'border-blocked' : 'border-surface-line'}`}
        {...input}
      />
      {error ? <Text className="mt-1 text-sm text-blocked">{error}</Text> : hint ? <Text className="mt-1 text-xs text-ink-muted">{hint}</Text> : null}
    </View>
  );
}

/** Segmented choice (language, gender type, billing mode, sharing). */
export function Choice<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label?: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View className="mb-3">
      {label ? <Text className="mb-1 text-sm font-medium text-ink">{label}</Text> : null}
      <View className="flex-row flex-wrap gap-2">
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable
              key={String(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange(o.value)}
              className={`min-h-11 min-w-11 items-center justify-center rounded-xl border px-4 ${selected ? 'border-brand bg-brand-light' : 'border-surface-line bg-surface'}`}
            >
              <Text className={`text-base ${selected ? 'font-semibold text-brand-dark' : 'text-ink'}`}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Every list has an empty state with the next action (FSD §7 screen rules). */
export function EmptyState({ title, hint, action, onAction, icon = 'albums-outline' }: {
  title: string;
  hint?: string;
  action?: string;
  onAction?: () => void;
  icon?: ComponentProps<typeof Ionicons>['name'];
}) {
  return (
    <View className="items-center rounded-2xl border border-dashed border-surface-line bg-surface px-6 py-10">
      <Ionicons name={icon} size={40} color="#9CA3AF" />
      <Text className="mt-3 text-center text-lg font-semibold text-ink">{title}</Text>
      {hint ? <Text className="mt-1 text-center text-sm text-ink-muted">{hint}</Text> : null}
      {action && onAction ? (
        <View className="mt-4 w-full">
          <Button title={action} onPress={onAction} />
        </View>
      ) : null}
    </View>
  );
}

export function ErrorBanner({ message, onRetry, retryLabel }: { message: string; onRetry?: () => void; retryLabel?: string }) {
  return (
    <View className="mb-3 rounded-xl bg-blocked-bg p-3">
      <Text className="text-sm text-blocked">{message}</Text>
      {onRetry ? (
        <Pressable onPress={onRetry} className="mt-1 min-h-11 justify-center">
          <Text className="font-semibold text-blocked">{retryLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Loading() {
  return (
    <View className="items-center py-10">
      <ActivityIndicator size="large" color="#0F766E" />
    </View>
  );
}

export function Row({ icon, title, subtitle, onPress, right }: {
  icon?: ComponentProps<typeof Ionicons>['name'];
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      className="min-h-14 flex-row items-center border-b border-surface-line bg-surface px-4 py-3"
    >
      {icon ? <Ionicons name={icon} size={22} color="#374151" style={{ marginRight: 12 }} /> : null}
      <View className="flex-1">
        <Text className="text-base text-ink">{title}</Text>
        {subtitle ? <Text className="text-sm text-ink-muted">{subtitle}</Text> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={18} color="#9CA3AF" /> : null)}
    </Pressable>
  );
}

/** Money label/value pair; amounts are formatted by the caller with formatINR (Indian grouping). */
export function Stat({ label, value, tone = 'default' }: { label: string; value: string; tone?: 'default' | 'good' | 'warn' }) {
  const color = tone === 'good' ? 'text-occupied' : tone === 'warn' ? 'text-notice' : 'text-ink';
  return (
    <View className="mb-2 w-1/2 pr-2">
      <Text className="text-xs text-ink-muted">{label}</Text>
      <Text className={`text-lg font-semibold ${color}`}>{value}</Text>
    </View>
  );
}
