import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT, SPACING, themedStyles } from '../../../constants/theme';

// Tap the row to tick it off; the pencil edits.
const BazarRow = ({ title, qty, price, bought, onToggle, onEdit }) => (
  <View style={styles.row}>
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: bought }}
      accessibilityLabel={[title, qty, price].filter(Boolean).join(', ')}
      onPress={onToggle}
      style={styles.main}
    >
      <Ionicons name={bought ? 'checkbox' : 'square-outline'} size={24} color={bought ? COLORS.success : COLORS.textMuted} />
      <View style={styles.text}>
        <Text style={[styles.title, bought && styles.done]} numberOfLines={2}>{title}</Text>
        {qty ? <Text style={styles.sub} numberOfLines={1}>{qty}</Text> : null}
      </View>
      {price ? <Text style={styles.price}>{price}</Text> : null}
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${title}`} onPress={onEdit} style={styles.edit}>
      <Ionicons name="create-outline" size={20} color={COLORS.textSecondary} />
    </Pressable>
  </View>
);

const styles = themedStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: 1, borderBottomColor: COLORS.border },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 58, paddingLeft: SPACING.lg, paddingVertical: SPACING.sm },
  text: { flex: 1, marginLeft: SPACING.md },
  title: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 },
  done: { color: COLORS.textMuted, textDecorationLine: 'line-through' },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
  price: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 14, marginLeft: SPACING.sm },
  edit: { width: 52, alignItems: 'center', justifyContent: 'center' },
}));

export default BazarRow;
