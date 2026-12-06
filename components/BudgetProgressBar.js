import React, { useEffect } from 'react';
import { View, Text, Pressable } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, Easing } from 'react-native-reanimated';
import { COLORS, FONT, SPACING, themedStyles } from '../constants/theme';
import { formatAmount } from '../utils/currency';
import CategoryIcon from './ui/CategoryIcon';

// Budget as a single sentence + a thick meter: how much is LEFT is the
// number people actually want, so that's the headline.
const BudgetProgressBar = ({ used = 0, budget = 0, currency = 'BDT', onSet }) => {
  const pct = budget > 0 ? Math.min((used / budget) * 100, 200) : 0;
  const w = useSharedValue(0);

  useEffect(() => {
    w.value = withTiming(Math.min(pct, 100), { duration: 700, easing: Easing.out(Easing.cubic) });
  }, [pct]);

  const fillStyle = useAnimatedStyle(() => ({ width: `${w.value}%` }));
  const color = pct >= 90 ? COLORS.danger : pct >= 60 ? COLORS.warning : COLORS.success;

  if (!budget || budget <= 0) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Set a monthly budget"
        onPress={onSet}
        style={({ pressed }) => [styles.card, styles.emptyRow, pressed && { opacity: 0.75 }]}
      >
        <CategoryIcon name="wallet-outline" color={COLORS.primary} size={44} />
        <View style={{ flex: 1, marginLeft: SPACING.md }}>
          <Text style={styles.title}>Set a monthly budget</Text>
          <Text style={styles.sub}>Get a heads-up before you overspend</Text>
        </View>
        <Text style={styles.link}>Set</Text>
      </Pressable>
    );
  }

  const left = budget - used;
  const over = left < 0;

  return (
    <View style={styles.card} accessible accessibilityLabel={`Budget: ${Math.round(pct)} percent used, ${formatAmount(Math.abs(left), currency)} ${over ? 'over' : 'left'}`}>
      <View style={styles.headRow}>
        <View>
          <Text style={styles.sub}>{over ? 'Over budget by' : 'Left to spend'}</Text>
          <Text style={[styles.big, over && { color: COLORS.danger }]}>{formatAmount(Math.abs(left), currency)}</Text>
        </View>
        <View style={[styles.pctChip, { backgroundColor: `${color}22` }]}>
          <Text style={[styles.pctText, { color }]}>{Math.round(pct)}%</Text>
        </View>
      </View>
      <View style={styles.track}>
        <Animated.View style={[styles.fill, { backgroundColor: color }, fillStyle]} />
      </View>
      <Text style={styles.foot}>
        {formatAmount(used, currency)} of {formatAmount(budget, currency)}
      </Text>
    </View>
  );
};

const styles = themedStyles(() => ({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
  },
  emptyRow: { flexDirection: 'row', alignItems: 'center', minHeight: 76 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15 },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13 },
  link: { color: COLORS.primary, fontFamily: FONT.semibold, fontSize: 14, paddingHorizontal: SPACING.sm },
  big: { color: COLORS.textPrimary, fontFamily: FONT.bold, fontSize: 28, letterSpacing: -1, marginTop: 2 },
  pctChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  pctText: { fontFamily: FONT.bold, fontSize: 13 },
  track: { height: 12, borderRadius: 6, backgroundColor: COLORS.track, marginTop: SPACING.lg, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 6 },
  foot: { color: COLORS.textMuted, fontFamily: FONT.regular, fontSize: 12, marginTop: SPACING.sm },
}));

export default BudgetProgressBar;
