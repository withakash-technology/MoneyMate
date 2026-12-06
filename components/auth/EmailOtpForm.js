import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { COLORS, FONT, SPACING, themedStyles } from '../../constants/theme';
import Button from '../ui/Button';
import Input from '../ui/Input';
import OtpInput from './OtpInput';
import { useAuth } from '../../context/AuthContext';
import { hError, hSuccess } from '../../utils/haptics';
import { OTP_LENGTH, RESEND_SECONDS, isValidEmail, normalizeEmail, INVALID_EMAIL_MESSAGE } from '../../lib/emailAuth';

// Two-step email sign-in: address -> six-digit code. Calls onSuccess() once
// the account is restored; the parent decides where to navigate.
export default function EmailOtpForm({ onSuccess }) {
  const { sendEmailOtp, verifyEmailOtp } = useAuth();
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const verifying = useRef(false);

  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [secondsLeft]);

  const send = async () => {
    if (busy) return;
    if (!isValidEmail(email)) { setError(INVALID_EMAIL_MESSAGE); return; }
    setError(null);
    setBusy(true);
    const r = await sendEmailOtp(email);
    setBusy(false);
    if (!r.ok) {
      hError();
      setError(r.error);
      // Rate-limited: hold the resend button for a while too.
      if (r.rateLimited) setSecondsLeft(RESEND_SECONDS);
      return;
    }
    setCode('');
    setStep('code');
    setSecondsLeft(RESEND_SECONDS);
  };

  const verify = async (token) => {
    if (verifying.current) return;
    verifying.current = true;
    setError(null);
    setBusy(true);
    const r = await verifyEmailOtp(email, token);
    setBusy(false);
    verifying.current = false;
    if (r.ok) {
      hSuccess();
      onSuccess?.();
      return;
    }
    hError();
    setError(r.error);
    if (r.invalidCode || r.expired) setCode('');
  };

  const changeEmail = () => {
    setStep('email');
    setCode('');
    setError(null);
    setSecondsLeft(0);
  };

  if (step === 'email') {
    return (
      <View style={styles.wrap}>
        <Input
          label="Email"
          variant="surface"
          leftIcon="mail-outline"
          value={email}
          onChangeText={(t) => { setEmail(t); if (error) setError(null); }}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          error={error}
          editable={!busy}
          style={{ marginBottom: SPACING.md }}
        />
        <Button title="Send code" variant="outline" onPress={send} loading={busy} disabled={!email.trim()} />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading} accessibilityRole="header">Enter your code</Text>
      <Text style={styles.sub}>
        We sent a {OTP_LENGTH}-digit code to {normalizeEmail(email)}.
      </Text>
      <OtpInput value={code} onChange={setCode} onComplete={verify} editable={!busy} hasError={!!error} />
      {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
      <View style={{ height: SPACING.lg }} />
      <Button
        title="Verify"
        variant="primary"
        onPress={() => verify(code)}
        loading={busy}
        disabled={code.length !== OTP_LENGTH}
      />
      <View style={styles.links}>
        <Pressable onPress={changeEmail} disabled={busy} accessibilityRole="button" accessibilityLabel="Change email" hitSlop={8}>
          <Text style={styles.link}>Change email</Text>
        </Pressable>
        <Pressable
          onPress={send}
          disabled={busy || secondsLeft > 0}
          accessibilityRole="button"
          accessibilityLabel={secondsLeft > 0 ? `Resend code in ${secondsLeft} seconds` : 'Resend code'}
          accessibilityState={{ disabled: busy || secondsLeft > 0 }}
          hitSlop={8}
        >
          <Text style={[styles.link, (busy || secondsLeft > 0) && { color: COLORS.textMuted }]}>
            {secondsLeft > 0 ? `Resend code in ${secondsLeft}s` : 'Resend code'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  wrap: { width: '100%' },
  heading: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 18, textAlign: 'center' },
  sub: {
    color: COLORS.textSecondary,
    fontFamily: FONT.regular,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: SPACING.lg,
  },
  error: {
    color: COLORS.danger,
    fontFamily: FONT.medium,
    fontSize: 13,
    textAlign: 'center',
    marginTop: SPACING.md,
  },
  links: { flexDirection: 'row', justifyContent: 'space-between', marginTop: SPACING.lg },
  link: { color: COLORS.primary, fontFamily: FONT.medium, fontSize: 14 },
}));
