import React from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { COLORS, FONT, SPACING, themedStyles } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import PageHeader from '../../components/ui/PageHeader';
import { useTheme } from '../../context/ThemeContext';

const THEME_OPTIONS = [
  { value: 'system', label: 'System', icon: 'phone-portrait-outline', hint: 'Match your phone\'s setting' },
  { value: 'light', label: 'Light', icon: 'sunny-outline', hint: 'Warm cream with red accents' },
  { value: 'dark', label: 'Dark', icon: 'moon-outline', hint: 'Deep ink with ember red' },
];

export default function AppearancePage() {
  const router = useRouter();
  const { mode: themeMode, setMode: setThemeMode } = useTheme();

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }}>
        <PageHeader title="Appearance" />
        <ScrollView contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge, gap: SPACING.sm }}>
          {THEME_OPTIONS.map((o) => {
            const active = o.value === themeMode;
            return (
              <Pressable
                key={o.value}
                onPress={async () => {
                  await setThemeMode(o.value);
                  router.back();
                }}
                style={[styles.item, active && { borderColor: COLORS.primary, backgroundColor: COLORS.tint }]}
              >
                <View style={[styles.icon, { backgroundColor: COLORS.tint, borderColor: COLORS.tintBorder }]}>
                  <Ionicons name={o.icon} size={20} color={COLORS.primary} />
                </View>
                <View style={{ flex: 1, marginLeft: SPACING.md }}>
                  <Text style={styles.label}>{o.label}</Text>
                  <Text style={styles.hint}>{o.hint}</Text>
                </View>
                <Ionicons
                  name={active ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={active ? COLORS.primary : COLORS.textMuted}
                />
              </Pressable>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    </GradientBackground>
  );
}

const styles = themedStyles(() => ({
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.lg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  label: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15 },
  hint: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
}));
