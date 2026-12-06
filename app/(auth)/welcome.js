import { KAV_BEHAVIOR } from '../../constants/keyboard';
import React, { useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, KeyboardAvoidingView, ScrollView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { COLORS, GRADIENTS, RADIUS, SHADOWS, SPACING, TEXT_STYLES, FONT, themedStyles } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import Button from '../../components/ui/Button';
import Logo from '../../components/Logo';
import EmailOtpForm from '../../components/auth/EmailOtpForm';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { hError, hSuccess } from '../../utils/haptics';

// Account is mandatory, and Google is the only way to get one: no passwords,
// no email codes. First sign-in creates the account, later ones restore it.
export default function Welcome() {
  const router = useRouter();
  const { signInWithGoogle, restoring } = useAuth();
  const { show } = useToast();
  const [error, setError] = useState(null);

  const onGoogle = async () => {
    setError(null);
    const r = await signInWithGoogle();
    if (r.ok) {
      hSuccess();
      router.replace('/(tabs)');
      return;
    }
    if (r.cancelled) return; // closed the Google window — nothing to report
    hError();
    setError(r.error);
    show('Sign-in failed', { variant: 'error', description: r.error });
  };

  if (restoring) {
    return (
      <GradientBackground>
        <SafeAreaView style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={COLORS.primary} size="large" />
          <Text style={{ color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 16, marginTop: SPACING.lg }}>
            Signing you in…
          </Text>
          <Text style={{ color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13, marginTop: 6 }}>
            Restoring your data
          </Text>
        </SafeAreaView>
      </GradientBackground>
    );
  }

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={KAV_BEHAVIOR}>
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
        <View style={styles.container}>
          <View style={{ flex: 1 }} />
          <View style={styles.logoStage}>
          <View pointerEvents="none" style={styles.haloOuter} />
          <View pointerEvents="none" style={styles.haloInner} />
          <Animated.View entering={FadeIn.duration(400)} style={[styles.logoWrap, SHADOWS.glow]}>
            <Logo size={112} />
          </Animated.View>
          </View>

          <Animated.Text entering={FadeInDown.duration(500).delay(200)} style={[TEXT_STYLES.h1, styles.title]}>
            MoneyMate<Text style={{ color: COLORS.primary }}>.</Text>
          </Animated.Text>
          <Animated.Text entering={FadeInDown.duration(500).delay(300)} style={styles.tagline}>
            Track smart. Spend smarter.
          </Animated.Text>

          <View style={{ flex: 1 }} />

          <Animated.View entering={FadeInDown.duration(500).delay(400)} style={{ width: '100%' }}>
            <Button
              title="Continue with Google"
              variant="primary"
              onPress={onGoogle}
              icon={<Ionicons name="logo-google" size={18} color={COLORS.white} />}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.orRow}>
              <View style={styles.orLine} />
              <Text style={styles.orText}>or</Text>
              <View style={styles.orLine} />
            </View>
            <EmailOtpForm onSuccess={() => router.replace('/(tabs)')} />
            <Text style={styles.fine}>
              Sign in once — your data is backed up and follows you to any phone.
            </Text>
          </Animated.View>
        </View>
        </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </GradientBackground>
  );
}

const styles = themedStyles(() => ({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.xl,
    paddingBottom: SPACING.xxl,
    alignItems: 'center',
  },
  logoStage: {
    width: 340,
    height: 300,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  haloOuter: {
    position: 'absolute',
    width: 340,
    height: 340,
    borderRadius: 170,
    borderWidth: 1,
    borderColor: COLORS.tintBorder,
    opacity: 0.5,
  },
  haloInner: {
    position: 'absolute',
    width: 250,
    height: 250,
    borderRadius: 125,
    backgroundColor: COLORS.tint,
  },
  logoWrap: {
    borderRadius: 56,
  },
  logoCircle: {
    width: 104,
    height: 104,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLetter: {
    fontSize: 44,
    fontFamily: FONT.bold,
    color: COLORS.white,
    letterSpacing: -2,
  },
  title: {
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
  error: {
    color: COLORS.danger,
    fontFamily: FONT.medium,
    fontSize: 13,
    textAlign: 'center',
    marginTop: SPACING.md,
  },
  orRow: { flexDirection: 'row', alignItems: 'center', marginVertical: SPACING.lg },
  orLine: { flex: 1, height: 1, backgroundColor: COLORS.border },
  orText: { color: COLORS.textMuted, fontFamily: FONT.regular, fontSize: 12, marginHorizontal: SPACING.md },
  fine: {
    color: COLORS.textMuted,
    fontFamily: FONT.regular,
    fontSize: 12,
    textAlign: 'center',
    marginTop: SPACING.lg,
    lineHeight: 18,
  },
  tagline: {
    color: COLORS.textSecondary,
    fontFamily: FONT.regular,
    fontSize: 16,
    textAlign: 'center',
  },
}));
