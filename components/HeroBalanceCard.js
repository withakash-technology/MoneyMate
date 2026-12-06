import React from 'react';
import { View, Text } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT, GRADIENTS, SHADOWS, SPACING, themedStyles } from '../constants/theme';
import { fmtMonth } from '../utils/date';
import { formatAmount } from '../utils/currency';
import AnimatedNumber from './AnimatedNumber';
import Sparkline from './charts/Sparkline';

// The one loud element on Home. The number is the point: huge, tabular,
// white on the brand gradient. The bar strip underneath shows how the month
// has gone day by day, and two glass tiles split income from spending.
const HeroBalanceCard = ({
  income = 0,
  expense = 0,
  currency = 'BDT',
  month = new Date(),
  mode = 'salary',
  count = 0,
  trend = [],
}) => {
  const expenseOnly = mode === 'expense_only';
  const net = income - expense;
  const [barsW, setBarsW] = React.useState(0);

  return (
    <View style={[styles.shadowWrap, SHADOWS.glow]}>
      <LinearGradient
        colors={GRADIENTS.hero}
        start={GRADIENTS.heroAngles.start}
        end={GRADIENTS.heroAngles.end}
        style={styles.card}
      >
        <View pointerEvents="none" style={styles.orbLight} />
        <View pointerEvents="none" style={styles.orbDark} />

        <View style={styles.topRow}>
          <Text style={styles.label}>{expenseOnly ? 'Spent this month' : 'Net balance'}</Text>
          <View style={styles.monthPill}>
            <Text style={styles.monthText}>{fmtMonth(month)}</Text>
          </View>
        </View>

        <AnimatedNumber value={expenseOnly ? expense : net} currency={currency} style={styles.balance} />
        <Text style={styles.subtitle}>
          {count} {count === 1 ? 'transaction' : 'transactions'} this month
        </Text>

        {trend.length > 0 ? (
          <View style={styles.bars} onLayout={(e) => setBarsW(e.nativeEvent.layout.width)}>
            {barsW > 0 ? <Sparkline data={trend} width={barsW} height={52} /> : null}
          </View>
        ) : null}

        {expenseOnly ? null : (
          <View style={styles.tiles}>
            <Tile icon="arrow-up" label="Income" value={formatAmount(income, currency)} />
            <Tile icon="arrow-down" label="Spent" value={formatAmount(expense, currency)} />
          </View>
        )}
      </LinearGradient>
    </View>
  );
};

const Tile = ({ icon, label, value }) => (
  <View style={styles.tile} accessible accessibilityLabel={`${label} ${value}`}>
    <View style={styles.tileIcon}>
      <Ionicons name={icon} size={14} color="#FFFFFF" />
    </View>
    <View style={{ marginLeft: SPACING.sm, flexShrink: 1 }}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.tileValue} numberOfLines={1}>{value}</Text>
    </View>
  </View>
);

const styles = themedStyles(() => ({
  shadowWrap: { borderRadius: 32 },
  card: { borderRadius: 32, padding: SPACING.xl, paddingTop: SPACING.xl, overflow: 'hidden' },
  orbLight: {
    position: 'absolute', right: -70, top: -80, width: 240, height: 240, borderRadius: 120,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  orbDark: {
    position: 'absolute', left: -60, bottom: -90, width: 200, height: 200, borderRadius: 100,
    backgroundColor: 'rgba(0,0,0,0.16)',
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: {
    color: 'rgba(255,255,255,0.82)', fontFamily: FONT.semibold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase',
  },
  monthPill: { backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: SPACING.md, paddingVertical: 5, borderRadius: 999 },
  monthText: { color: '#FFFFFF', fontFamily: FONT.semibold, fontSize: 12 },
  balance: { fontSize: 52, fontFamily: FONT.bold, color: '#FFFFFF', letterSpacing: -2, lineHeight: 60, marginTop: SPACING.md },
  subtitle: { color: 'rgba(255,255,255,0.78)', fontFamily: FONT.regular, fontSize: 13, marginTop: 2 },
  bars: { marginTop: SPACING.lg, height: 52 },
  tiles: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.lg },
  tile: {
    flex: 1, flexDirection: 'row', alignItems: 'center', padding: SPACING.md, borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  tileIcon: {
    width: 28, height: 28, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  tileLabel: { color: 'rgba(255,255,255,0.75)', fontFamily: FONT.medium, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase' },
  tileValue: { color: '#FFFFFF', fontFamily: FONT.semibold, fontSize: 16, letterSpacing: -0.3, marginTop: 1 },
}));

export default HeroBalanceCard;
