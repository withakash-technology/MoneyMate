import React, { useMemo } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { COLORS, FONT, SPACING, themedStyles } from '../../constants/theme';
import Card from '../ui/Card';
import { useData } from '../../context/data/DataProvider';
import { formatAmount } from '../../utils/currency';
import { toDisplayNumber } from '../../lib/money';
import { daysUntilDue, dueLabel, sortBills } from './billUtils';

const MAX_ROWS = 3;

// Home card: active rules due within the next 7 days (or overdue and still
// waiting). Renders nothing when there are none.
const UpcomingBillsCard = () => {
  const router = useRouter();
  const { recurring, settings } = useData();
  const upcoming = useMemo(
    () => sortBills(recurring.filter((r) => r.is_active && daysUntilDue(r) <= 7)),
    [recurring]
  );
  if (upcoming.length === 0) return null;
  const shown = upcoming.slice(0, MAX_ROWS);

  return (
    <Pressable onPress={() => router.push('/bills')} accessibilityRole="button" accessibilityLabel="Upcoming bills, open all bills">
      <Card style={{ marginHorizontal: SPACING.xl, marginTop: SPACING.lg }}>
        <View style={styles.head}>
          <Text style={styles.heading}>Upcoming bills</Text>
          <View style={styles.more}>
            <Text style={styles.moreText}>{upcoming.length > MAX_ROWS ? `All ${upcoming.length}` : 'Open'}</Text>
            <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
          </View>
        </View>
        {shown.map((r) => (
          <View key={r.id} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={1}>{r.title || 'Bill'}</Text>
              <Text style={[styles.sub, daysUntilDue(r) <= 0 && { color: COLORS.danger }]}>{dueLabel(r)}</Text>
            </View>
            <Text style={styles.amount}>{formatAmount(toDisplayNumber(r.amount_minor), settings.currency)}</Text>
          </View>
        ))}
      </Card>
    </Pressable>
  );
};

const styles = themedStyles(() => ({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SPACING.sm },
  heading: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15 },
  more: { flexDirection: 'row', alignItems: 'center' },
  moreText: { color: COLORS.textMuted, fontFamily: FONT.medium, fontSize: 12 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: SPACING.sm },
  title: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 14 },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 1 },
  amount: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 14 },
}));

export default UpcomingBillsCard;
