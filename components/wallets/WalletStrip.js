import React, { useMemo } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { COLORS, FONT, RADIUS, SPACING, themedStyles } from '../../constants/theme';
import { useData, useFeature } from '../../context/data/DataProvider';
import { formatAmount } from '../../utils/currency';
import { hLight } from '../../utils/haptics';

// Home: horizontal strip of wallet chips with their balances. Hidden until the
// user has more than the single default Cash wallet, or it has money in it.
const WalletStrip = () => {
  const router = useRouter();
  const { settings, activeProfile } = useData();
  const { data } = useFeature('wallets');

  const wallets = useMemo(
    () => (data?.wallets || []).filter((w) => !w.is_archived && (!activeProfile?.id || w.profile_id === activeProfile.id)),
    [data, activeProfile?.id]
  );
  const balances = data?.balances || {};
  if (!wallets.length) return null;
  if (wallets.length === 1 && !(balances[wallets[0].id] || 0)) return null;

  return (
    <View style={styles.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.content}>
        {wallets.map((w) => {
          const bal = (balances[w.id] || 0) / 100;
          return (
            <Pressable
              key={w.id}
              accessibilityRole="button"
              accessibilityLabel={`${w.name} wallet, ${formatAmount(bal, settings.currency)}`}
              onPress={() => { hLight(); router.push('/wallets'); }}
              style={({ pressed }) => [styles.chip, pressed && { backgroundColor: COLORS.surfacePressed }]}
            >
              <View style={styles.nameRow}>
                <Ionicons name={w.icon || 'wallet-outline'} size={14} color={COLORS.textSecondary} />
                <Text style={styles.name} numberOfLines={1}>{w.name}</Text>
              </View>
              <Text style={[styles.balance, bal < 0 && { color: COLORS.expense }]} numberOfLines={1}>
                {formatAmount(bal, settings.currency)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = themedStyles(() => ({
  wrap: { marginTop: SPACING.md },
  content: { paddingHorizontal: SPACING.xl, gap: SPACING.sm },
  chip: {
    minWidth: 120, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md, borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 12.5, maxWidth: 110 },
  balance: { color: COLORS.textPrimary, fontFamily: FONT.bold, fontSize: 17, letterSpacing: -0.3, marginTop: 4 },
}));

export default WalletStrip;
