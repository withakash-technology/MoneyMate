import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';

// Title block for every bottom sheet: title on the left, a quiet close button
// on the right, and one muted line of context underneath.
const SheetHeader = ({ title, subtitle, onClose }) => (
  <View style={styles.wrap}>
    <View style={styles.row}>
      <View style={{ flex: 1, paddingRight: SPACING.md }}>
        <Text style={TEXT_STYLES.h2} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        onPress={onClose}
        hitSlop={10}
        style={({ pressed }) => [styles.close, pressed && { backgroundColor: COLORS.surfacePressed }]}
      >
        <Ionicons name="close" size={18} color={COLORS.textSecondary} />
      </Pressable>
    </View>
  </View>
);

const styles = themedStyles(() => ({
  wrap: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.lg,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    marginBottom: SPACING.lg,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  subtitle: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14, marginTop: 4, lineHeight: 20 },
  close: {
    width: 36, height: 36, borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1, borderColor: COLORS.border,
    alignItems: 'center', justifyContent: 'center',
  },
}));

export default SheetHeader;
