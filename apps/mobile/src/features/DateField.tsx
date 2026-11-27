import { addDays, isLocalDate, todayIST, type LocalDate } from '@pgos/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Choice, Field } from '../ui';

/** "27/11/2026" → "2026-11-27" (null if invalid). */
export function parseDDMMYYYY(text: string): LocalDate | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  return isLocalDate(iso) ? iso : null;
}

export function toDDMMYYYY(date: LocalDate): string {
  const [y, mo, d] = date.split('-');
  return `${d}/${mo}/${y}`;
}

/** Quick date choice: Today, Yesterday or a typed date. Business dates are IST (FSD §6.1). */
export function DateField({ label, value, onChange, error }: { label: string; value: LocalDate; onChange: (d: LocalDate) => void; error?: string }) {
  const { t } = useTranslation();
  const today = todayIST();
  const yesterday = addDays(today, -1);
  const preset = value === today ? 'today' : value === yesterday ? 'yesterday' : 'other';
  const [mode, setMode] = useState<'today' | 'yesterday' | 'other'>(preset);
  const [text, setText] = useState(preset === 'other' ? toDDMMYYYY(value) : '');
  return (
    <View>
      <Choice
        label={label}
        options={[
          { value: 'today' as const, label: t('checkin.today') },
          { value: 'yesterday' as const, label: t('checkin.yesterday') },
          { value: 'other' as const, label: t('checkin.otherDate') },
        ]}
        value={mode}
        onChange={(m) => {
          setMode(m);
          if (m === 'today') onChange(today);
          if (m === 'yesterday') onChange(yesterday);
          if (m === 'other') setText(toDDMMYYYY(value));
        }}
      />
      {mode === 'other' ? (
        <Field
          label={label}
          value={text}
          placeholder="27/11/2026"
          keyboardType="numbers-and-punctuation"
          hint={t('checkin.dateHint')}
          error={error}
          onChangeText={(v) => {
            setText(v);
            const d = parseDDMMYYYY(v);
            if (d) onChange(d);
          }}
        />
      ) : null}
    </View>
  );
}
