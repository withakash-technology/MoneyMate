import React from 'react';
import { View, Text } from 'react-native';
import Chip from '../../ui/Chip';
import { SPACING, TEXT_STYLES } from '../../../constants/theme';

// A labelled row of choices with 44pt touch targets.
const ChipRow = ({ label, options, value, onChange }) => (
  <View style={{ marginBottom: SPACING.lg }}>
    {label ? <Text style={[TEXT_STYLES.bodySmall, { marginBottom: SPACING.sm }]}>{label}</Text> : null}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} />
      ))}
    </View>
  </View>
);

export default ChipRow;
