import { renderTemplate, TEMPLATE_SAMPLE, unknownPlaceholders, type Language, type MessageKind } from '@pgos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, RotateCcw } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, TextInput, View } from 'react-native';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { Button, Card, Choice, colors, ErrorBanner, Loading, Pill, Screen, Section, T, tap } from '../../src/ui';

interface TemplateRow {
  kind: MessageKind;
  placeholders: string[];
  languages: { language: Language; text: string; isDefault: boolean; defaultText: string }[];
}

/** FR-10.5 message templates with {placeholders} and a live preview (Owner). */
export default function Templates() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const orgId = useAuth((s) => s.currentOrgId);
  const q = useQuery({ queryKey: ['org', orgId, 'templates'], queryFn: () => api<TemplateRow[]>('/org/templates') });
  const [kind, setKind] = useState<MessageKind>('RENT_REMINDER');
  const [language, setLanguage] = useState<Language>('en');
  const [text, setText] = useState('');
  const row = q.data?.find((r) => r.kind === kind);
  const current = row?.languages.find((l) => l.language === language);
  useEffect(() => {
    if (current) setText(current.text);
  }, [current]);

  const save = useMutation({
    mutationFn: (value: string | null) => api<TemplateRow[]>('/org/templates', { method: 'PATCH', body: { kind, language, text: value } }),
    onSuccess: (data) => qc.setQueryData(['org', orgId, 'templates'], data),
  });

  if (q.isLoading || !row || !current) return <Screen edges={['bottom']}>{q.error ? <ErrorBanner message={errorMessage(t, q.error)} /> : <Loading />}</Screen>;
  const unknown = unknownPlaceholders(kind, text);
  const dirty = text.trim() !== current.text;

  return (
    <Screen edges={['bottom']}>
      {save.error ? <ErrorBanner message={errorMessage(t, save.error)} /> : null}
      <Choice
        variant="chips"
        options={(['RENT_REMINDER', 'RECEIPT', 'VACANCY_SHARE', 'SETTLEMENT'] as const).map((k) => ({ value: k, label: t(`templates.kinds.${k}`) }))}
        value={kind}
        onChange={setKind}
      />
      <Choice
        label={t('templates.language')}
        options={[
          { value: 'en' as const, label: t('templates.languages.en') },
          { value: 'hi' as const, label: t('templates.languages.hi') },
        ]}
        value={language}
        onChange={setLanguage}
      />
      <T className="-mt-2 mb-4 text-xs text-ink-muted">{t('templates.languageHint')}</T>

      <Card className="mb-4">
        <View className="mb-2 flex-row items-center justify-between">
          <T w="medium" className="text-[13px] text-ink-soft">
            {t('templates.text')}
          </T>
          <Pill tone={current.isDefault ? 'ink' : 'brand'} caps={false} label={current.isDefault ? t('templates.default') : t('templates.custom')} />
        </View>
        <TextInput
          accessibilityLabel={t('templates.text')}
          multiline
          value={text}
          onChangeText={setText}
          className={`min-h-[120px] rounded-xl border px-3 py-3 text-[15px] leading-6 text-ink ${unknown.length ? 'border-blocked' : 'border-line-strong'}`}
          style={{ fontFamily: 'Inter_500Medium', textAlignVertical: 'top', outlineStyle: 'none' } as object}
        />
        {unknown.length ? <T className="mt-1.5 text-[13px] text-blocked">{unknown.map((u) => `{${u}}`).join(' ')}</T> : null}
        <T className="mb-2 mt-3 text-xs text-ink-muted">{t('templates.insert')}</T>
        <View className="flex-row flex-wrap gap-2">
          {row.placeholders.map((p) => (
            <Pressable
              key={p}
              onPress={() => {
                tap();
                setText((x) => `${x}${x.endsWith(' ') || !x ? '' : ' '}{${p}}`);
              }}
              className="rounded-full border border-line-strong bg-surface-sunken px-3 py-1.5"
            >
              <T w="semibold" className="text-xs text-ink-soft">{`{${p}}`}</T>
            </Pressable>
          ))}
        </View>
      </Card>

      <Section title={t('templates.preview')}>
        <View className="self-end rounded-2xl rounded-tr-sm px-4 py-3" style={{ backgroundColor: '#DCF8C6', maxWidth: '92%' }}>
          <T className="text-[15px] leading-6" style={{ color: colors.ink.DEFAULT }}>
            {renderTemplate(text, TEMPLATE_SAMPLE)}
          </T>
        </View>
      </Section>

      <Button variant="brand" icon={Check} title={t('templates.save')} onPress={() => save.mutate(text.trim())} loading={save.isPending} disabled={!dirty || unknown.length > 0 || text.trim().length < 5} />
      {!current.isDefault ? <Button variant="ghost" icon={RotateCcw} title={t('templates.reset')} onPress={() => save.mutate(null)} disabled={save.isPending} /> : null}
    </Screen>
  );
}
