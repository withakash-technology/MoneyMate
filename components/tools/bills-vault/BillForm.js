import React from 'react';
import { View, Text } from 'react-native';
import Input from '../../ui/Input';
import Chip from '../../ui/Chip';
import { SPACING, TEXT_STYLES } from '../../../constants/theme';
import { BILL_TYPES } from '../../../lib/tools/bills-vault';

const BillForm = ({ value, onChange }) => {
  const set = (key) => (v) => onChange((s) => ({ ...s, [key]: v }));
  return (
    <View>
      <Input variant="surface" label="Biller name" placeholder="DESCO, Titas, Link3" autoCapitalize="words" value={value?.title || ''} onChangeText={set('title')} />
      <Text style={[TEXT_STYLES.bodySmall, { marginBottom: SPACING.sm }]}>Type</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginBottom: SPACING.lg }}>
        {BILL_TYPES.map((t) => (
          <Chip key={t.value} size="md" label={t.label} icon={t.icon} selected={value?.type === t.value} onPress={() => set('type')(t.value)} />
        ))}
      </View>
      <Input variant="surface" label="Account or meter number" value={value?.account_no || ''} onChangeText={set('account_no')} />
      <Input variant="surface" label="Due day of month" placeholder="1 to 31" keyboardType="number-pad" maxLength={2} hint="Short months use their last day." value={value?.due_day || ''} onChangeText={set('due_day')} />
      <Input variant="surface" label="Usual amount (optional)" keyboardType="decimal-pad" value={value?.amount || ''} onChangeText={set('amount')} />
    </View>
  );
};

export default BillForm;
