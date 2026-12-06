import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { COLORS, FONT, SPACING, themedStyles } from '../constants/theme';
import CategoryIcon from './ui/CategoryIcon';
import { hLight } from '../utils/haptics';

// Four shortcuts under the balance card: the two things people do most
// (log an expense / income) and the two places they go next.
const QuickActions = ({ expenseOnly = false }) => {
  const router = useRouter();
  const actions = [
    { key: 'expense', label: 'Expense', icon: 'remove', color: COLORS.expense, go: () => router.push({ pathname: '/add-transaction', params: { type: 'expense' } }) },
    ...(expenseOnly
      ? []
      : [{ key: 'income', label: 'Income', icon: 'add', color: COLORS.income, go: () => router.push({ pathname: '/add-transaction', params: { type: 'income' } }) }]),
    { key: 'stats', label: 'Stats', icon: 'pie-chart-outline', color: COLORS.primary, go: () => router.push('/(tabs)/analytics') },
    { key: 'history', label: 'History', icon: 'receipt-outline', color: COLORS.accent, go: () => router.push('/(tabs)/history') },
  ];

  return (
    <View style={styles.row}>
      {actions.map((a) => (
        <Pressable
          key={a.key}
          accessibilityRole="button"
          accessibilityLabel={a.label}
          onPress={() => { hLight(); a.go(); }}
          android_ripple={{ color: `${a.color}33`, borderless: true }}
          style={({ pressed }) => [styles.item, pressed && { opacity: 0.7 }]}
        >
          <CategoryIcon name={a.icon} color={a.color} size={56} />
          <Text style={styles.label}>{a.label}</Text>
        </Pressable>
      ))}
    </View>
  );
};

const styles = themedStyles(() => ({
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: SPACING.xl },
  item: { alignItems: 'center', flex: 1, minHeight: 88 },
  label: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 12, marginTop: SPACING.sm },
}));

export default QuickActions;
