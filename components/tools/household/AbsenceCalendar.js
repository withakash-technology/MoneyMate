import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { COLORS, FONT, SPACING, themedStyles } from '../../../constants/theme';
import { dayInMonth, monthDate } from '../../../lib/tools/bills-vault';
import { dayKey } from '../../../lib/tools/household';
import { fmt } from '../../../utils/date';

const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// One month; tap a day to mark or unmark it as absent.
const AbsenceCalendar = ({ month, absent, onToggle, disabled }) => {
  const first = monthDate(month);
  const days = dayInMonth(month, 31).getDate();
  const cells = [...Array(first.getDay()).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const marked = new Set(absent);

  return (
    <View style={styles.grid}>
      {WEEK.map((d) => <View key={d} style={styles.cell}><Text style={styles.week}>{d}</Text></View>)}
      {cells.map((day, i) => {
        if (!day) return <View key={`blank-${i}`} style={styles.cell} />;
        const date = dayInMonth(month, day);
        const key = dayKey(date);
        const on = marked.has(key);
        return (
          <Pressable
            key={key}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on, disabled }}
            accessibilityLabel={`Absent on ${fmt(date, 'd MMMM')}`}
            disabled={disabled}
            onPress={() => onToggle(key, on)}
            style={styles.cell}
          >
            <View style={[styles.day, on && styles.on]}>
              <Text style={[styles.dayText, on && styles.onText]}>{day}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = themedStyles(() => ({
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: SPACING.sm },
  cell: { width: `${100 / 7}%`, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  week: { color: COLORS.textMuted, fontFamily: FONT.medium, fontSize: 12 },
  day: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: COLORS.primary },
  dayText: { color: COLORS.textPrimary, fontFamily: FONT.regular, fontSize: 14 },
  onText: { color: COLORS.textOnPrimary, fontFamily: FONT.semibold },
}));

export default AbsenceCalendar;
