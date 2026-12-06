import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { COLORS, FONT, RADIUS, SPACING, themedStyles } from '../../constants/theme';
import { useFeature, useData } from '../../context/data/DataProvider';
import { formatAmount } from '../../utils/currency';

// Home card: "Pabo X · Dibo Y" linking to /debts. Hidden until someone is added.
const DebtsCard = () => {
  const router = useRouter();
  const { data } = useFeature('debts');
  const { settings } = useData();
  if (!data || !data.people || data.people.length === 0) return null;
  const currency = settings?.currency;
  return (
    <View style={{ paddingHorizontal: SPACING.xl, marginTop: SPACING.lg }}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="Open Dena-Paona"
        onPress={() => router.push('/debts')}
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
      >
        <Ionicons name="swap-horizontal" size={20} color={COLORS.primary} />
        <View style={{ flex: 1, marginLeft: SPACING.md }}>
          <Text style={styles.title}>Dena-Paona</Text>
          <Text style={styles.sub} numberOfLines={1}>
            <Text style={{ color: COLORS.income }}>Pabo {formatAmount(data.pabo / 100, currency)}</Text>
            {'  ·  '}
            <Text style={{ color: COLORS.expense }}>Dibo {formatAmount(data.dibo / 100, currency)}</Text>
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
      </Pressable>
    </View>
  );
};

const styles = themedStyles(() => ({
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.lg, minHeight: 64 },
  title: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15 },
  sub: { fontFamily: FONT.medium, fontSize: 13, marginTop: 2, color: COLORS.textSecondary },
}));

export default DebtsCard;
