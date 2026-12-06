import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT, RADIUS, SPACING, themedStyles } from '../../constants/theme';
import Card from '../ui/Card';
import CategoryIcon from '../ui/CategoryIcon';
import Button from '../ui/Button';
import { formatAmount } from '../../utils/currency';
import { toDisplayNumber } from '../../lib/money';
import { dueLabel, frequencyLabel, isDueNow, isRemindOnlyRule, daysUntilDue } from './billUtils';

const BillRow = ({ bill, category, currency, onPress, onPay, onSkip }) => {
  const due = isDueNow(bill);
  const days = daysUntilDue(bill);
  const urgent = bill.is_active && days <= 0;
  return (
    <Card style={{ marginBottom: SPACING.md }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Edit ${bill.title || 'bill'}`} style={styles.top}>
        <CategoryIcon name={category?.icon || 'repeat-outline'} color={category?.color || COLORS.primary} size={42} />
        <View style={{ flex: 1, marginLeft: SPACING.md }}>
          <Text style={styles.title} numberOfLines={1}>{bill.title || (bill.type === 'income' ? 'Income' : 'Bill')}</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {frequencyLabel(bill.frequency)} · {isRemindOnlyRule(bill) ? 'Remind only' : 'Posts automatically'}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.amount}>{formatAmount(toDisplayNumber(bill.amount_minor), currency)}</Text>
          <Text style={[styles.status, urgent && { color: COLORS.danger }]}>
            {bill.is_active ? dueLabel(bill) : 'Paused'}
          </Text>
        </View>
      </Pressable>
      {due ? (
        <View style={styles.actions}>
          <Button title="Pay now" size="sm" onPress={onPay} fullWidth={false} style={{ flex: 1 }} />
          <Button title="Skip" size="sm" variant="outline" onPress={onSkip} fullWidth={false} style={{ flex: 1 }} />
        </View>
      ) : null}
    </Card>
  );
};

const styles = themedStyles(() => ({
  top: { flexDirection: 'row', alignItems: 'center' },
  title: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 16 },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
  amount: { color: COLORS.textPrimary, fontFamily: FONT.bold, fontSize: 16 },
  status: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 12, marginTop: 2 },
  actions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.md, borderRadius: RADIUS.md },
}));

export default BillRow;
