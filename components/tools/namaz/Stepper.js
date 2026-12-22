import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT, themedStyles } from '../../../constants/theme';

// Minus / value / plus, with 44pt buttons.
export default function Stepper({ label, value, text, step = 1, min, max, onChange }) {
  const button = (icon, next, word) => {
    const off = next < min || next > max;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${word} ${label}`}
        accessibilityState={{ disabled: off }}
        disabled={off}
        onPress={() => onChange(next)}
        style={({ pressed }) => [styles.button, off && { opacity: 0.35 }, pressed && { backgroundColor: COLORS.surfacePressed }]}
      >
        <Ionicons name={icon} size={18} color={COLORS.textPrimary} />
      </Pressable>
    );
  };
  return (
    <View style={styles.wrap}>
      {button('remove', value - step, 'Decrease')}
      <Text style={styles.value} accessibilityLabel={`${label}: ${text}`}>{text}</Text>
      {button('add', value + step, 'Increase')}
    </View>
  );
}

const styles = themedStyles(() => ({
  wrap: { flexDirection: 'row', alignItems: 'center' },
  button: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 62, textAlign: 'center', color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 13 },
}));
