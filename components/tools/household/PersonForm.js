import React from 'react';
import { View, Text } from 'react-native';
import Input from '../../ui/Input';
import Chip from '../../ui/Chip';
import Toggle from '../../ui/Toggle';
import { COLORS, FONT, SPACING, TEXT_STYLES } from '../../../constants/theme';
import { ROLES } from '../../../lib/tools/household';
import { parseDay } from '../../../lib/tools/bills-vault';
import { optionalAmount } from '../../../lib/tools/bazar';
import { toInputText } from '../../../lib/money';

export const BLANK_PERSON = { id: null, title: '', role: 'maid', salary: '', pay_day: '', deduct_absence: false, per_day: '' };

export const personToForm = (p) => ({
  id: p.id,
  title: p.title,
  role: p.data.role,
  salary: toInputText(p.data.salary_minor),
  pay_day: String(p.data.pay_day),
  deduct_absence: !!p.data.deduct_absence,
  per_day: p.data.per_day_minor > 0 ? toInputText(p.data.per_day_minor) : '',
});

// Form text -> { title, data }. Throws a short message for the form sheet.
export const formToPerson = (form) => {
  const title = form.title.trim();
  if (!title) throw new Error('Enter a name');
  const salary = optionalAmount(form.salary);
  if (!salary.ok || !(salary.minor > 0)) throw new Error('Enter the monthly salary');
  const payDay = parseDay(form.pay_day);
  if (!payDay) throw new Error('Enter a pay day from 1 to 31');
  const perDay = form.deduct_absence ? optionalAmount(form.per_day) : { ok: true, minor: null };
  if (!perDay.ok) throw new Error('Enter a valid amount per day');
  return {
    title,
    data: {
      role: form.role,
      salary_minor: salary.minor,
      pay_day: payDay,
      deduct_absence: form.deduct_absence,
      per_day_minor: perDay.minor,
    },
  };
};

const PersonForm = ({ value, onChange }) => {
  const set = (key) => (v) => onChange((s) => ({ ...s, [key]: v }));
  return (
    <View>
      <Input variant="surface" label="Name" autoCapitalize="words" value={value?.title || ''} onChangeText={set('title')} />
      <Text style={[TEXT_STYLES.bodySmall, { marginBottom: SPACING.sm }]}>Role</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginBottom: SPACING.lg }}>
        {ROLES.map((r) => (
          <Chip key={r.value} label={r.label} icon={r.icon} selected={value?.role === r.value} onPress={() => set('role')(r.value)} />
        ))}
      </View>
      <Input variant="surface" label="Monthly salary" keyboardType="decimal-pad" value={value?.salary || ''} onChangeText={set('salary')} />
      <Input
        variant="surface"
        label="Pay day"
        placeholder="1 to 31"
        keyboardType="number-pad"
        maxLength={2}
        hint="Days 1 to 15 pay the month before. Days 16 to 31 pay the same month."
        value={value?.pay_day || ''}
        onChangeText={set('pay_day')}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, marginBottom: SPACING.md }}>
        <Text style={{ flex: 1, color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 }}>Cut pay for absent days</Text>
        <Toggle value={!!value?.deduct_absence} onChange={set('deduct_absence')} />
      </View>
      {value?.deduct_absence ? (
        <Input
          variant="surface"
          label="Amount per absent day (optional)"
          keyboardType="decimal-pad"
          hint="Empty means salary divided by 30."
          value={value?.per_day || ''}
          onChangeText={set('per_day')}
        />
      ) : null}
    </View>
  );
};

export default PersonForm;
