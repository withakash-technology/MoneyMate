import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';
import CategoryIcon from '../ui/CategoryIcon';
import Toggle from '../ui/Toggle';

// Building blocks shared by the Settings page and its sub-pages, so every
// settings screen looks the same.
export const Section = ({ title, children }) => (
  <View style={{ marginTop: SPACING.lg, paddingHorizontal: SPACING.xl }}>
    {title ? <Text style={[TEXT_STYLES.label, { marginBottom: SPACING.sm }]}>{title}</Text> : null}
    <View style={styles.group}>{children}</View>
  </View>
);

export const Row = ({ icon, label, value, onPress, danger }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={value ? `${label}, ${value}` : label}
    onPress={onPress}
    android_ripple={{ color: COLORS.shimmer }}
    style={({ pressed }) => [styles.row, pressed && { backgroundColor: COLORS.surfacePressed }]}
  >
    <CategoryIcon name={icon} color={danger ? COLORS.danger : COLORS.primary} size={38} />
    <Text style={{ flex: 1, marginLeft: SPACING.md, color: danger ? COLORS.danger : COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 }}>
      {label}
    </Text>
    {value ? (
      <Text style={styles.value} numberOfLines={1}>{value}</Text>
    ) : null}
    {onPress ? <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} /> : null}
  </Pressable>
);

export const RowToggle = ({ icon, label, value, onChange }) => (
  <View style={styles.row}>
    <CategoryIcon name={icon} color={COLORS.primary} size={38} />
    <Text style={{ flex: 1, marginLeft: SPACING.md, color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 }}>{label}</Text>
    <Toggle value={value} onChange={onChange} />
  </View>
);

const styles = themedStyles(() => ({
  group: {
    backgroundColor: COLORS.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    minHeight: 62,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  value: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13, marginRight: SPACING.sm, maxWidth: 160 },
}));
