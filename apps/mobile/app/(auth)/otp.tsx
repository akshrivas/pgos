import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Text, View } from 'react-native';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import type { SessionResponse } from '../../src/lib/types';
import { useAuth } from '../../src/state/auth';
import { Button, ErrorBanner, Field, Screen } from '../../src/ui';

const RESEND_SECONDS = 30;

/** FR-1.1 step 2: 6-digit code. */
export default function Otp() {
  const { t } = useTranslation();
  const phone = useAuth((s) => s.pendingPhone);
  const demoCode = useAuth((s) => s.demoCode);
  const setPendingPhone = useAuth((s) => s.setPendingPhone);
  const applySession = useAuth((s) => s.applySession);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (!phone) router.replace('/login');
  }, [phone]);
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const verify = useMutation({
    mutationFn: () =>
      api<SessionResponse>('/auth/otp/verify', { method: 'POST', auth: false, body: { phone, code, deviceId: `${Platform.OS}-app` } }),
    onSuccess: (session) => applySession(session),
  });
  const resend = useMutation({
    mutationFn: () =>
      api<{ demoCode?: string }>('/auth/otp/send', { method: 'POST', auth: false, body: { phone } }),
    onSuccess: (res) => {
      setWait(RESEND_SECONDS);
      setPendingPhone(phone, res.demoCode ?? null);
    },
  });

  const submit = () => {
    if (/^\d{6}$/.test(code)) verify.mutate();
  };

  return (
    <Screen>
      <View className="mb-6 mt-12">
        <Text className="text-2xl font-bold text-ink">{t('auth.otpTitle')}</Text>
        <Text className="mt-2 text-base text-ink-muted">{t('auth.otpSentTo', { phone: phone ?? '' })}</Text>
      </View>
      {demoCode ? (
        <View className="mb-3 rounded-xl bg-notice-bg p-3">
          <Text className="text-base text-notice">{t('auth.demoCode', { code: demoCode })}</Text>
        </View>
      ) : null}
      {verify.error ? <ErrorBanner message={errorMessage(t, verify.error)} /> : null}
      {resend.error ? <ErrorBanner message={errorMessage(t, resend.error)} /> : null}
      <Field
        label={t('auth.otpLabel')}
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoComplete="sms-otp"
        textContentType="oneTimeCode"
        maxLength={6}
        autoFocus
        onSubmitEditing={submit}
      />
      <Button title={t('auth.verify')} onPress={submit} disabled={code.length !== 6} loading={verify.isPending} />
      <Button
        variant="ghost"
        title={wait > 0 ? t('auth.resendIn', { seconds: wait }) : t('auth.resend')}
        disabled={wait > 0}
        loading={resend.isPending}
        onPress={() => resend.mutate()}
      />
      <Button variant="ghost" title={t('auth.changeNumber')} onPress={() => router.replace('/login')} />
    </Screen>
  );
}
