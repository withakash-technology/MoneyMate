import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Toggle from '../../ui/Toggle';
import { COLORS, FONT, SPACING, themedStyles } from '../../../constants/theme';

// A labelled switch. The whole row can be tapped.
export default function ToggleRow({ title, subtitle, value, onChange, plain = false }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityState={{ checked: !!value }}
      onPress={() => onChange(!value)}
      style={[styles.row, !plain && styles.boxed]}
    >
      <View style={{ flex: 1, paddingRight: SPACING.md }}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
      </View>
      <Toggle value={value} onChange={onChange} />
    </Pressable>
  );
}

const styles = themedStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingVertical: SPACING.sm, marginBottom: SPACING.sm },
  boxed: { marginBottom: 0, paddingHorizontal: SPACING.lg, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  title: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
}));
