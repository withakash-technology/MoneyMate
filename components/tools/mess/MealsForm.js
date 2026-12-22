import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Input from '../../ui/Input';
import { COLORS, FONT, SPACING, themedStyles } from '../../../constants/theme';
import { optionalAmount } from '../../../lib/tools/bazar';
import { mealText } from '../../../lib/tools/mess';

export const mealsToForm = (group) => Object.fromEntries(
  group.data.members.map((m) => [m.id, group.data.meals?.[m.id] ? mealText(group.data.meals[m.id]) : '']),
);

// Text per member -> counts in hundredths.
export const formToMeals = (form) => {
  const meals = {};
  for (const [id, text] of Object.entries(form)) {
    const count = optionalAmount(text);
    if (!count.ok) throw new Error('Meal counts must be numbers like 30 or 30.5');
    if (count.minor > 0) meals[id] = count.minor;
  }
  return meals;
};

const MealsForm = ({ group, value, onChange }) => {
  const step = (id, by) => {
    const count = optionalAmount(value?.[id]);
    const next = Math.max(0, (count.ok ? count.minor || 0 : 0) + by);
    onChange((s) => ({ ...s, [id]: next ? mealText(next) : '' }));
  };
  const button = (id, name, icon, by, label) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} for ${name}`} onPress={() => step(id, by)} style={styles.step}>
      <Ionicons name={icon} size={20} color={COLORS.textPrimary} />
    </Pressable>
  );
  return (
    <View>
      {group.data.members.map((m) => (
        <View key={m.id} style={styles.row}>
          <Text style={styles.name} numberOfLines={1}>{m.name}</Text>
          {button(m.id, m.name, 'remove', -100, 'One meal less')}
          <Input
            variant="surface"
            placeholder="0"
            keyboardType="decimal-pad"
            value={value?.[m.id] || ''}
            onChangeText={(text) => onChange((s) => ({ ...s, [m.id]: text }))}
            style={styles.input}
            inputStyle={{ textAlign: 'center' }}
          />
          {button(m.id, m.name, 'add', 100, 'One meal more')}
        </View>
      ))}
    </View>
  );
};

const styles = themedStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginBottom: SPACING.sm },
  name: { flex: 1, color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 },
  input: { width: 88, marginBottom: 0 },
  step: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
}));

export default MealsForm;
