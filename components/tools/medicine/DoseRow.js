import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { COLORS, FONT, RADIUS, SPACING, themedStyles } from '../../../constants/theme';
import { fmtTime } from '../../../utils/date';

// One of today's doses. The row is not tappable, so the button stays its own
// target for screen readers.
const DoseRow = ({ dose, now, onTake, onUndo }) => {
  const { item, at, taken } = dose;
  const due = !taken && at <= now;
  const status = taken ? 'Taken' : due ? 'Due' : '';
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, paddingRight: SPACING.md }}>
        <Text style={[styles.title, taken && styles.done]} numberOfLines={2}>{item.title}</Text>
        <Text style={[styles.sub, due && { color: COLORS.warning }]} numberOfLines={2}>
          {[fmtTime(at), item.data?.dose, status].filter(Boolean).join(', ')}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${taken ? 'Undo' : 'Mark taken'}: ${item.title}, ${fmtTime(at)}`}
        onPress={taken ? onUndo : onTake}
        style={({ pressed }) => [styles.button, !taken && styles.primary, pressed && { opacity: 0.8 }]}
      >
        <Text style={[styles.buttonText, !taken && { color: COLORS.textOnPrimary }]}>{taken ? 'Undo' : 'Taken'}</Text>
      </Pressable>
    </View>
  );
};

const styles = themedStyles(() => ({
  row: {
    flexDirection: 'row', alignItems: 'center', minHeight: 68,
    paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  title: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 },
  done: { color: COLORS.textMuted, textDecorationLine: 'line-through' },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
  button: {
    minWidth: 84, minHeight: 44, paddingHorizontal: SPACING.md, borderRadius: RADIUS.md,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.border,
  },
  primary: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  buttonText: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 14 },
}));

export default DoseRow;
