import React from 'react';
import { View, Text } from 'react-native';
import Input from '../../ui/Input';
import { COLORS, FONT, SPACING, TEXT_STYLES, themedStyles } from '../../../constants/theme';
import { dateFromParts, parseDay } from '../../../lib/tools/documents';
import { fmt } from '../../../utils/date';

// Expiry dates are often years ahead (passport, license), too far to reach a
// month at a time in the calendar, so the date is typed as printed.
const ExpiryDateInput = ({ value, onChange }) => {
  const key = dateFromParts(value.day, value.month, value.year);
  const complete = value.day && value.month && value.year.length === 4;

  const part = (field, label, placeholder, max) => (
    <Input
      label={label}
      value={value[field]}
      onChangeText={(t) => onChange({ ...value, [field]: t.replace(/\D/g, '') })}
      placeholder={placeholder}
      keyboardType="number-pad"
      maxLength={max}
      variant="surface"
      style={[styles.part, field === 'year' && { flex: 1.4, marginRight: 0 }]}
    />
  );

  return (
    <View style={{ marginBottom: SPACING.lg }}>
      <Text style={[TEXT_STYLES.label, { marginBottom: SPACING.sm }]}>Expiry date</Text>
      <View style={styles.row}>
        {part('day', 'Day', '15', 2)}
        {part('month', 'Month', '3', 2)}
        {part('year', 'Year', '2030', 4)}
      </View>
      {complete ? (
        <Text style={[styles.preview, !key && { color: COLORS.danger }]}>
          {key ? fmt(parseDay(key)) : 'That is not a real date'}
        </Text>
      ) : null}
    </View>
  );
};

const styles = themedStyles(() => ({
  row: { flexDirection: 'row' },
  part: { flex: 1, marginRight: SPACING.sm, marginBottom: 0 },
  preview: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13, marginTop: SPACING.sm },
}));

export default ExpiryDateInput;
