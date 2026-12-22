import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Input from '../../ui/Input';
import SegmentedControl from '../../ui/SegmentedControl';
import { COLORS, FONT, SPACING, TEXT_STYLES } from '../../../constants/theme';
import { GROUP_TYPES, memberInUse } from '../../../lib/tools/mess';
import { uuid } from '../../../utils/uuid';

const member = () => ({ id: uuid(), name: '' });

export const blankGroup = () => ({ id: null, title: '', type: 'mess', members: [member(), member()] });
export const groupToForm = (g) => ({ id: g.id, title: g.title, type: g.data.type, members: g.data.members.map((m) => ({ ...m })) });

// Form -> { title, data }. Empty member rows are dropped. Messages never
// contain names: form errors are logged.
export const formToGroup = (form, group = null, expenses = []) => {
  const title = form.title.trim();
  if (!title) throw new Error('Enter a group name');
  const members = form.members.map((m) => ({ id: m.id, name: m.name.trim() })).filter((m) => m.name);
  if (members.length < 2) throw new Error('Add at least two members');
  if (new Set(members.map((m) => m.name.toLowerCase())).size !== members.length) throw new Error('Two members have the same name');
  if (group) {
    const kept = new Set(members.map((m) => m.id));
    if (group.data.members.some((m) => !kept.has(m.id) && memberInUse(group, expenses, m.id))) {
      throw new Error('A member with expenses or meals cannot be removed');
    }
    if (form.type !== 'mess' && expenses.some((e) => e.data.by_meals)) {
      throw new Error('This group has meal expenses, so it has to stay a mess');
    }
  }
  // Meal counts mean nothing on a tour and could not be edited there.
  return { title, data: { type: form.type, members, ...(form.type === 'mess' ? {} : { meals: {} }) } };
};

const GroupForm = ({ value, onChange }) => {
  const members = value?.members || [];
  const setMembers = (next) => onChange((s) => ({ ...s, members: next }));
  return (
    <View>
      <Input variant="surface" label="Group name" placeholder="Mirpur mess, Sylhet tour" autoCapitalize="words" value={value?.title || ''} onChangeText={(title) => onChange((s) => ({ ...s, title }))} />
      <View style={{ marginBottom: SPACING.lg }}>
        <SegmentedControl options={GROUP_TYPES} value={value?.type || 'mess'} onChange={(type) => onChange((s) => ({ ...s, type }))} />
      </View>
      <Text style={[TEXT_STYLES.bodySmall, { marginBottom: SPACING.sm }]}>Members, including you</Text>
      {members.map((m, i) => (
        <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Input
            variant="surface"
            placeholder={`Member ${i + 1}`}
            autoCapitalize="words"
            value={m.name}
            onChangeText={(name) => setMembers(members.map((x) => (x.id === m.id ? { ...x, name } : x)))}
            style={{ flex: 1, marginBottom: SPACING.sm }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${m.name || `member ${i + 1}`}`}
            onPress={() => setMembers(members.filter((x) => x.id !== m.id))}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginBottom: SPACING.sm }}
          >
            <Ionicons name="close-circle" size={20} color={COLORS.textMuted} />
          </Pressable>
        </View>
      ))}
      <Pressable accessibilityRole="button" onPress={() => setMembers([...members, member()])} style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={{ color: COLORS.primary, fontFamily: FONT.semibold, fontSize: 14 }}>Add member</Text>
      </Pressable>
    </View>
  );
};

export default GroupForm;
