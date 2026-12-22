import React from 'react';
import { View, Text } from 'react-native';
import Input from '../../ui/Input';
import Chip from '../../ui/Chip';
import SegmentedControl from '../../ui/SegmentedControl';
import { SPACING, TEXT_STYLES } from '../../../constants/theme';
import { optionalAmount } from '../../../lib/tools/bazar';
import { toInputText } from '../../../lib/money';

const SPLITS = [
  { value: 'equal', label: 'Split equally' },
  { value: 'meals', label: 'By meals' },
];

export const blankExpense = (group) => ({
  id: null,
  title: '',
  amount: '',
  payer_id: group.data.members[0]?.id || null,
  split: 'equal',
  split_ids: group.data.members.map((m) => m.id),
});

export const expenseToForm = (e) => ({
  id: e.id,
  title: e.title,
  amount: toInputText(e.data.amount_minor),
  payer_id: e.data.payer_id,
  split: e.data.by_meals ? 'meals' : 'equal',
  split_ids: e.data.split_ids || [],
});

export const formToExpense = (form, group) => {
  const amount = optionalAmount(form.amount);
  if (!amount.ok || !(amount.minor > 0)) throw new Error('Enter the amount');
  const title = form.title.trim();
  if (!title) throw new Error('Write what it was for');
  const ids = group.data.members.map((m) => m.id);
  if (!ids.includes(form.payer_id)) throw new Error('Choose who paid');
  const byMeals = group.data.type === 'mess' && form.split === 'meals';
  const splitIds = byMeals ? [] : form.split_ids.filter((id) => ids.includes(id));
  if (!byMeals && !splitIds.length) throw new Error('Choose who shares it');
  return {
    title,
    data: { group_id: group.id, amount_minor: amount.minor, payer_id: form.payer_id, by_meals: byMeals, split_ids: splitIds },
  };
};

const Chips = ({ children }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginBottom: SPACING.lg }}>{children}</View>
);

const ExpenseForm = ({ group, value, onChange }) => {
  const set = (key) => (v) => onChange((s) => ({ ...s, [key]: v }));
  const picked = new Set(value?.split_ids || []);
  return (
    <View>
      <Input variant="surface" label="Amount" keyboardType="decimal-pad" value={value?.amount || ''} onChangeText={set('amount')} />
      <Input variant="surface" label="What was it for" placeholder="Bazar, rent, bus fare" autoCapitalize="sentences" value={value?.title || ''} onChangeText={set('title')} />
      <Text style={[TEXT_STYLES.bodySmall, { marginBottom: SPACING.sm }]}>Paid by</Text>
      <Chips>
        {group.data.members.map((m) => (
          <Chip key={m.id} label={m.name} selected={value?.payer_id === m.id} onPress={() => set('payer_id')(m.id)} />
        ))}
      </Chips>
      {group.data.type === 'mess' ? (
        <View style={{ marginBottom: SPACING.lg }}>
          <SegmentedControl options={SPLITS} value={value?.split || 'equal'} onChange={set('split')} />
        </View>
      ) : null}
      {group.data.type === 'mess' && value?.split === 'meals' ? (
        <Text style={TEXT_STYLES.bodySmall}>Shared by how many meals each member ate.</Text>
      ) : (
        <>
          <Text style={[TEXT_STYLES.bodySmall, { marginBottom: SPACING.sm }]}>Shared by</Text>
          <Chips>
            {group.data.members.map((m) => (
              <Chip
                key={m.id}
                label={m.name}
                icon={picked.has(m.id) ? 'checkmark' : undefined}
                selected={picked.has(m.id)}
                onPress={() => set('split_ids')(picked.has(m.id) ? value.split_ids.filter((id) => id !== m.id) : [...value.split_ids, m.id])}
              />
            ))}
          </Chips>
        </>
      )}
    </View>
  );
};

export default ExpenseForm;
