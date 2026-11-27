import { zodResolver } from '@hookform/resolvers/zod';
import { otpSendSchema } from '@pgos/shared';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';
import { setLanguage } from '../../src/i18n';
import { api } from '../../src/lib/api';
import { errorMessage, fieldError } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { Button, Choice, ErrorBanner, Field, Screen } from '../../src/ui';

/** FR-1.1 step 1: phone number. */
export default function Login() {
  const { t, i18n } = useTranslation();
  const setPendingPhone = useAuth((s) => s.setPendingPhone);
  const form = useForm<{ phone: string }>({ resolver: zodResolver(otpSendSchema), defaultValues: { phone: '' } });
  const send = useMutation({
    mutationFn: (phone: string) =>
      api<{ expiresInSeconds: number; demoCode?: string }>('/auth/otp/send', { method: 'POST', auth: false, body: { phone } }),
  });

  const onSubmit = form.handleSubmit(async ({ phone }) => {
    const res = await send.mutateAsync(phone);
    setPendingPhone(phone, res.demoCode ?? null);
    router.push('/otp');
  });

  return (
    <Screen>
      <View className="mb-8 mt-12">
        <Text className="text-3xl font-bold text-brand">{t('auth.title')}</Text>
        <Text className="mt-2 text-base text-ink-muted">{t('auth.tagline')}</Text>
      </View>
      <Choice
        options={[
          { value: 'hi', label: 'हिंदी' },
          { value: 'en', label: 'English' },
        ]}
        value={i18n.language === 'hi' ? 'hi' : 'en'}
        onChange={(lang) => setLanguage(lang)}
      />
      {send.error ? <ErrorBanner message={errorMessage(t, send.error)} /> : null}
      <Controller
        control={form.control}
        name="phone"
        render={({ field, fieldState }) => (
          <Field
            label={t('auth.phoneLabel')}
            placeholder={t('auth.phonePlaceholder')}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            maxLength={16}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldError(t, fieldState.error?.message)}
            onSubmitEditing={onSubmit}
          />
        )}
      />
      <Button title={t('auth.sendOtp')} onPress={onSubmit} loading={send.isPending} />
    </Screen>
  );
}
