import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { COLORS, FONT, SPACING, themedStyles } from '../../constants/theme';
import { fmtTime } from '../../utils/date';
import { formatSigned } from '../../utils/currency';
import { hLight } from '../../utils/haptics';
import CategoryIcon from '../ui/CategoryIcon';

// One transaction: squircle category icon, title over "category · time", and
// the signed amount on the right. Flat — the card/section around it provides
// the container, so rows can be stacked without nested borders.
const TransactionRow = ({ tx, category, currency = 'BDT', onPress, onLongPress, style }) => {
  const income = tx.type === 'income';
  const color = category?.color || (income ? COLORS.income : COLORS.expense);
  const icon = category?.icon || (income ? 'arrow-up' : 'arrow-down');
  const title = tx.title || (income ? 'Income' : 'Expense');
  const amount = formatSigned(tx.amount, tx.type, currency);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${income ? 'income' : 'expense'} ${amount}`}
      onPress={() => { hLight(); onPress?.(tx); }}
      onLongPress={onLongPress ? () => onLongPress(tx) : undefined}
      android_ripple={{ color: COLORS.shimmer }}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: COLORS.surfacePressed }, style]}
    >
      <CategoryIcon name={icon} color={color} size={46} />
      <View style={styles.middle}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        <Text style={styles.sub} numberOfLines={1}>
          {category?.name || (income ? 'Income' : 'Expense')} · {fmtTime(tx.created_at || tx.date)}
        </Text>
      </View>
      <Text style={[styles.amount, { color: income ? COLORS.income : COLORS.textPrimary }]}>{amount}</Text>
    </Pressable>
  );
};

const styles = themedStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.lg, paddingVertical: 12, minHeight: 72 },
  middle: { flex: 1, marginLeft: SPACING.md },
  title: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15 },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12.5, marginTop: 3 },
  amount: { fontFamily: FONT.bold, fontSize: 16, letterSpacing: -0.3, marginLeft: SPACING.sm },
}));

export default TransactionRow;
