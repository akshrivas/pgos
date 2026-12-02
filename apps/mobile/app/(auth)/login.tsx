import { zodResolver } from '@hookform/resolvers/zod';
import { otpSendSchema } from '@pgos/shared';
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ArrowRight, ShieldCheck } from 'lucide-react-native';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Linking, Platform, View } from 'react-native';
import { Brand } from '../../src/features/Brand';
import { HINDI_ENABLED, setLanguage } from '../../src/i18n';
import { api, legalUrl } from '../../src/lib/api';
import { errorMessage, fieldError } from '../../src/lib/errors';
import { useAuth } from '../../src/state/auth';
import { Button, Choice, colors, ErrorBanner, Field, Screen, T } from '../../src/ui';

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
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
      <Screen edges={['top', 'bottom']}>
        <View className="mt-8">
          <Brand size={52} withName />
        </View>
        <View className="mb-10 mt-12">
          <T w="bold" className="text-[34px] leading-[42px]" style={{ letterSpacing: -1 }}>
            {t('auth.headline')}
          </T>
          <T className="mt-3 text-base leading-6 text-ink-muted">{t('auth.subhead')}</T>
        </View>

        {HINDI_ENABLED ? (
          <Choice
            options={[
              { value: 'hi', label: 'हिंदी' },
              { value: 'en', label: 'English' },
            ]}
            value={i18n.language === 'hi' ? 'hi' : 'en'}
            onChange={(lang) => setLanguage(lang)}
          />
        ) : null}
        {send.error ? <ErrorBanner message={errorMessage(t, send.error)} /> : null}
        <Controller
          control={form.control}
          name="phone"
          render={({ field, fieldState }) => (
            <Field
              label={t('auth.phoneLabel')}
              prefix="+91"
              placeholder={t('auth.phonePlaceholder')}
              keyboardType="phone-pad"
              autoComplete="tel"
              textContentType="telephoneNumber"
              maxLength={16}
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              error={fieldError(t, fieldState.error?.message)}
              hint={t('auth.smsNote')}
              onSubmitEditing={onSubmit}
            />
          )}
        />
        <Button title={t('auth.sendOtp')} icon={ArrowRight} onPress={onSubmit} loading={send.isPending} />
        <View className="mt-8 flex-row items-center justify-center">
          <ShieldCheck size={15} color={colors.ink.faint} />
          <T className="ml-1.5 text-xs text-ink-faint">{t('auth.trust')}</T>
        </View>
        <T className="mt-3 text-center text-xs text-ink-faint">
          {t('auth.agree')}{' '}
          <T className="text-xs" style={{ color: colors.brand.DEFAULT }} onPress={() => void Linking.openURL(legalUrl('terms'))}>
            {t('auth.terms')}
          </T>{' '}
          {t('auth.and')}{' '}
          <T className="text-xs" style={{ color: colors.brand.DEFAULT }} onPress={() => void Linking.openURL(legalUrl('privacy'))}>
            {t('auth.privacy')}
          </T>
        </T>
      </Screen>
    </KeyboardAvoidingView>
  );
}
