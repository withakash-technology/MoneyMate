import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval,
  addMonths, isSameDay, isSameMonth, format,
} from 'date-fns';
import Sheet from './Sheet';
import Button from './Button';
import { COLORS, FONT, RADIUS, SPACING, themedStyles } from '../../constants/theme';
import { hSelection } from '../../utils/haptics';

// Themed stand-in for @react-native-community/datetimepicker, with the same
// props and event shape, so screens only swap the import.
//   mode="date": month grid.   mode="time": hour and minute chips.
// Mounted only while it should be open; it calls onChange({ type:'set' | 'dismissed' }, date).
const DateTimePicker = ({ value, mode = 'date', onChange }) => {
  const initial = value instanceof Date && !isNaN(value) ? value : new Date();
  const [draft, setDraft] = useState(initial);
  const [month, setMonth] = useState(startOfMonth(initial));

  const finish = (type, date) => onChange?.({ type }, date);

  const days = useMemo(() => {
    const from = startOfWeek(startOfMonth(month), { weekStartsOn: 0 });
    const to = endOfWeek(endOfMonth(month), { weekStartsOn: 0 });
    return eachDayOfInterval({ start: from, end: to });
  }, [month]);

  const pickDay = (d) => {
    hSelection();
    const next = new Date(d);
    next.setHours(draft.getHours(), draft.getMinutes(), 0, 0);
    setDraft(next);
  };

  const setHour = (h) => { hSelection(); const n = new Date(draft); n.setHours(h); setDraft(n); };
  const setMinute = (m) => { hSelection(); const n = new Date(draft); n.setMinutes(m); setDraft(n); };

  const header = mode === 'time'
    ? format(draft, 'h:mm a')
    : format(draft, 'EEE, d MMM yyyy');

  return (
    <Sheet visible onClose={() => finish('dismissed', initial)}>
      <View style={styles.wrap}>
        <Text style={styles.label}>{mode === 'time' ? 'Time' : 'Date'}</Text>
        <Text style={styles.headline}>{header}</Text>

        {mode === 'date' ? (
          <>
            <View style={styles.monthRow}>
              <Pressable onPress={() => setMonth(addMonths(month, -1))} hitSlop={10} accessibilityLabel="Previous month" style={styles.navBtn}>
                <Ionicons name="chevron-back" size={20} color={COLORS.textPrimary} />
              </Pressable>
              <Text style={styles.monthTitle}>{format(month, 'MMMM yyyy')}</Text>
              <Pressable onPress={() => setMonth(addMonths(month, 1))} hitSlop={10} accessibilityLabel="Next month" style={styles.navBtn}>
                <Ionicons name="chevron-forward" size={20} color={COLORS.textPrimary} />
              </Pressable>
            </View>
            <View style={styles.weekRow}>
              {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                <Text key={`${d}${i}`} style={styles.weekday}>{d}</Text>
              ))}
            </View>
            <View style={styles.grid}>
              {days.map((d) => {
                const selected = isSameDay(d, draft);
                const inMonth = isSameMonth(d, month);
                return (
                  <Pressable
                    key={d.toISOString()}
                    onPress={() => pickDay(d)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[styles.cell, selected && { backgroundColor: COLORS.primary, borderRadius: RADIUS.full }]}
                  >
                    <Text style={[
                      styles.cellText,
                      !inMonth && { color: COLORS.textMuted, opacity: 0.5 },
                      selected && { color: COLORS.textOnPrimary, fontFamily: FONT.semibold },
                    ]}>
                      {d.getDate()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : (
          <>
            <Text style={styles.sub}>Hour</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {Array.from({ length: 24 }, (_, h) => (
                <Chip key={h} label={format(new Date(2000, 0, 1, h), 'h a')} active={draft.getHours() === h} onPress={() => setHour(h)} />
              ))}
            </ScrollView>
            <Text style={styles.sub}>Minute</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {Array.from({ length: 60 }, (_, m) => (
                <Chip key={m} label={String(m).padStart(2, '0')} active={draft.getMinutes() === m} onPress={() => setMinute(m)} />
              ))}
            </ScrollView>
          </>
        )}

        <View style={styles.actions}>
          <Button title="Cancel" variant="ghost" onPress={() => finish('dismissed', initial)} style={{ flex: 1 }} />
          <Button title="Done" onPress={() => finish('set', draft)} style={{ flex: 1, marginLeft: SPACING.sm }} />
        </View>
      </View>
    </Sheet>
  );
};

const Chip = ({ label, active, onPress }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityState={{ selected: active }}
    style={[styles.chip, active && { backgroundColor: COLORS.primary, borderColor: COLORS.primary }]}
  >
    <Text style={[styles.chipText, active && { color: COLORS.textOnPrimary }]}>{label}</Text>
  </Pressable>
);

const styles = themedStyles(() => ({
  wrap: { paddingHorizontal: SPACING.xl, paddingBottom: SPACING.lg },
  label: { color: COLORS.textMuted, fontFamily: FONT.medium, fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  headline: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 22, marginBottom: SPACING.lg },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SPACING.md },
  navBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surface },
  monthTitle: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 16 },
  weekRow: { flexDirection: 'row', marginBottom: SPACING.xs },
  weekday: { flex: 1, textAlign: 'center', color: COLORS.textMuted, fontFamily: FONT.medium, fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, height: 42, alignItems: 'center', justifyContent: 'center' },
  cellText: { color: COLORS.textPrimary, fontFamily: FONT.regular, fontSize: 15 },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13, marginTop: SPACING.md, marginBottom: SPACING.sm },
  chipRow: { gap: SPACING.sm, paddingRight: SPACING.lg },
  chip: { paddingHorizontal: SPACING.md, height: 38, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surface },
  chipText: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 14 },
  actions: { flexDirection: 'row', marginTop: SPACING.xl },
}));

export default DateTimePicker;
