import React from 'react';
import { View, Text, Pressable, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { COLORS, FONT, RADIUS, SPACING, themedStyles } from '../../constants/theme';
import { useFeature } from '../../context/data/DataProvider';

// Home card: "3 new bKash/Nagad transactions found - Review". Nothing is added
// until the user approves each one on the review screen.
const SmsBanner = () => {
  const router = useRouter();
  const { data } = useFeature('sms');
  if (Platform.OS !== 'android' || !data?.enabled || !data.pending?.length) return null;
  const n = data.pending.length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${n} new transactions found in your messages. Review`}
      onPress={() => router.push('/sms-review')}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
    >
      <View style={styles.icon}>
        <Ionicons name="chatbubble-ellipses-outline" size={20} color={COLORS.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{n} new {n === 1 ? 'transaction' : 'transactions'} found</Text>
        <Text style={styles.sub}>From your bKash / Nagad / bank messages</Text>
      </View>
      <Text style={styles.action}>Review</Text>
      <Ionicons name="chevron-forward" size={16} color={COLORS.primary} />
    </Pressable>
  );
};

const styles = themedStyles(() => ({
  card: {
    flexDirection: 'row', alignItems: 'center', marginHorizontal: SPACING.xl, marginTop: SPACING.md,
    padding: SPACING.md, backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, borderWidth: 1, borderColor: COLORS.border,
  },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surfaceElevated, marginRight: SPACING.md },
  title: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 14 },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 1 },
  action: { color: COLORS.primary, fontFamily: FONT.semibold, fontSize: 13, marginRight: 2 },
}));

export default SmsBanner;
