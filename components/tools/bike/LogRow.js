import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { ItemRow } from '../ToolKit';
import { COLORS, FONT, SPACING, themedStyles } from '../../../constants/theme';

// One fill or service, with its "Add as expense" action underneath.
export default function LogRow({ onExpense, ...row }) {
  return (
    <View>
      <ItemRow {...row} />
      {onExpense ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Add as expense, ${row.title}, ${row.subtitle}`}
          onPress={onExpense}
          style={({ pressed }) => [styles.expense, pressed && { backgroundColor: COLORS.surfacePressed }]}
        >
          <Text style={styles.expenseText}>Add as expense</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = themedStyles(() => ({
  expense: { minHeight: 44, justifyContent: 'center', paddingHorizontal: SPACING.lg, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  expenseText: { color: COLORS.primary, fontFamily: FONT.medium, fontSize: 14 },
}));
