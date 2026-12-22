import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import CategoryIcon from '../../ui/CategoryIcon';
import Button from '../../ui/Button';
import { COLORS, FONT, SPACING, themedStyles } from '../../../constants/theme';
import { billType, monthDate } from '../../../lib/tools/bills-vault';
import { fmt } from '../../../utils/date';

const plural = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

export const statusText = ({ state, days, due, month }) => {
  if (state === 'paid') return `Paid for ${fmt(monthDate(month), 'MMMM')}`;
  if (state === 'overdue') return `Overdue by ${plural(-days)} (${fmt(due, 'd MMM')})`;
  if (days === 0) return 'Due today';
  if (state === 'soon') return `Due soon, in ${plural(days)} (${fmt(due, 'd MMM')})`;
  return `Due on ${fmt(due, 'd MMM')}`;
};

const BillCard = ({ bill, status, amount, onEdit, onMarkPaid, onPay, onUndo }) => {
  const type = billType(bill.data.type);
  const color = status.state === 'overdue' ? COLORS.danger
    : status.state === 'soon' ? COLORS.warning
      : status.state === 'paid' ? COLORS.success : COLORS.textSecondary;
  const month = fmt(monthDate(status.month), 'MMMM');

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <CategoryIcon name={type.icon} color={COLORS.primary} size={38} />
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={2}>{bill.title}</Text>
          <Text style={styles.sub}>{type.label}</Text>
        </View>
        {amount ? <Text style={styles.amount}>{amount}</Text> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${bill.title}`} onPress={onEdit} style={styles.icon}>
          <Ionicons name="create-outline" size={20} color={COLORS.textSecondary} />
        </Pressable>
      </View>
      {bill.data.account_no ? (
        <View style={styles.account}>
          <Text style={styles.accountLabel}>Account or meter no. (hold to copy)</Text>
          <Text selectable style={styles.accountNo}>{bill.data.account_no}</Text>
        </View>
      ) : null}
      <Text style={[styles.status, { color }]}>{statusText(status)}</Text>
      {status.state === 'paid' ? (
        <Pressable accessibilityRole="button" onPress={onUndo} style={styles.undo}>
          <Text style={styles.undoText}>Mark {month} unpaid</Text>
        </Pressable>
      ) : (
        <View style={styles.actions}>
          <Button title="Mark paid" variant="subtle" size="md" fullWidth={false} style={styles.action} onPress={onMarkPaid} />
          <Button title="Pay and record" size="md" fullWidth={false} style={styles.action} onPress={onPay} />
        </View>
      )}
    </View>
  );
};

const styles = themedStyles(() => ({
  card: {
    backgroundColor: COLORS.surface, borderRadius: 24, borderWidth: 1, borderColor: COLORS.border,
    padding: SPACING.lg, marginBottom: SPACING.md,
  },
  head: { flexDirection: 'row', alignItems: 'center' },
  text: { flex: 1, marginLeft: SPACING.md },
  title: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15 },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
  amount: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15, marginLeft: SPACING.sm },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -SPACING.sm },
  account: { marginTop: SPACING.md },
  accountLabel: { color: COLORS.textMuted, fontFamily: FONT.regular, fontSize: 12 },
  accountNo: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 18, paddingVertical: SPACING.xs },
  status: { fontFamily: FONT.medium, fontSize: 13, marginTop: SPACING.sm },
  actions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.md },
  action: { flex: 1 },
  undo: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  undoText: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13 },
}));

export default BillCard;
