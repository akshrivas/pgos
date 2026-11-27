import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ArrowLeft, Sparkles } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View } from 'react-native';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import type { SessionResponse } from '../../src/lib/types';
import { useAuth } from '../../src/state/auth';
import { Button, colors, ErrorBanner, IconButton, Num, OtpInput, Screen, T } from '../../src/ui';

const RESEND_SECONDS = 30;

/** +919876543210 → +91 98765 43210 */
function prettyPhone(phone: string | null): string {
  const d = (phone ?? '').replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : phone ?? '';
}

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
    mutationFn: (c: string) =>
      api<SessionResponse>('/auth/otp/verify', { method: 'POST', auth: false, body: { phone, code: c, deviceId: `${Platform.OS}-app` } }),
    onSuccess: (session) => applySession(session),
  });
  const resend = useMutation({
    mutationFn: () => api<{ demoCode?: string }>('/auth/otp/send', { method: 'POST', auth: false, body: { phone } }),
    onSuccess: (res) => {
      setWait(RESEND_SECONDS);
      setPendingPhone(phone, res.demoCode ?? null);
    },
  });

  const change = (v: string) => {
    setCode(v);
    // Submit as soon as the 6th digit is in.
    if (v.length === 6 && !verify.isPending) verify.mutate(v);
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <View className="mt-2">
        <IconButton icon={ArrowLeft} label={t('common.back')} onPress={() => router.replace('/login')} />
      </View>
      <View className="mb-8 mt-8">
        <T w="bold" className="text-[30px] leading-9" style={{ letterSpacing: -0.8 }}>
          {t('auth.otpTitle')}
        </T>
        <T className="mt-2 text-base text-ink-muted">{t('auth.otpSentTo', { phone: prettyPhone(phone) })}</T>
      </View>

      {demoCode ? (
        <View className="mb-5 flex-row items-center rounded-2xl border border-notice/20 bg-notice-bg px-4 py-3.5">
          <Sparkles size={18} color={colors.notice.DEFAULT} />
          <View className="ml-3 flex-1">
            <T w="medium" className="text-xs text-notice">
              {t('auth.demoLabel')}
            </T>
            <Num className="text-xl text-ink" style={{ letterSpacing: 4 }}>
              {demoCode}
            </Num>
          </View>
        </View>
      ) : null}

      {verify.error ? <ErrorBanner message={errorMessage(t, verify.error)} /> : null}
      {resend.error ? <ErrorBanner message={errorMessage(t, resend.error)} /> : null}
      <OtpInput label={t('auth.otpLabel')} value={code} onChange={change} onSubmit={() => code.length === 6 && verify.mutate(code)} />
      <Button title={t('auth.verify')} onPress={() => verify.mutate(code)} disabled={code.length !== 6} loading={verify.isPending} />
      <Button
        variant="ghost"
        title={wait > 0 ? t('auth.resendIn', { seconds: wait }) : t('auth.resend')}
        disabled={wait > 0}
        loading={resend.isPending}
        onPress={() => resend.mutate()}
      />
    </Screen>
  );
}
