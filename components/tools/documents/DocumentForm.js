import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import Input from '../../ui/Input';
import Chip from '../../ui/Chip';
import { FormSheet } from '../ToolKit';
import { useToast } from '../../ui/Toast';
import ExpiryDateInput from './ExpiryDateInput';
import { askForReminders } from './askForReminders';
import { SPACING, TEXT_STYLES } from '../../../constants/theme';
import { DOC_TYPES, typeLabel, dateFromParts, noonISO } from '../../../lib/tools/documents';

const EMPTY_DATE = { day: '', month: '', year: '' };

const toParts = (key) => {
  const [year, month, day] = String(key || '').split('-');
  return day ? { day: String(Number(day)), month: String(Number(month)), year } : EMPTY_DATE;
};

const DocumentForm = ({ visible, item, onClose, add, update, remove }) => {
  const { show } = useToast();
  const [type, setType] = useState('passport');
  const [name, setName] = useState('');
  const [date, setDate] = useState(EMPTY_DATE);

  useEffect(() => {
    if (!visible) return;
    setType(item?.data?.type || 'passport');
    setName(item?.data?.name || '');
    setDate(toParts(item?.data?.expiry));
  }, [visible, item?.id]);

  const save = async () => {
    const custom = name.trim();
    if (type === 'other' && !custom) throw new Error('Give this document a name');
    const expiry = dateFromParts(date.day, date.month, date.year);
    if (!expiry) throw new Error('Enter the expiry date as day, month and year');
    await askForReminders(show);
    const fields = { title: custom || typeLabel(type), data: { type, name: custom, expiry }, due_date: noonISO(expiry) };
    if (item) await update(item.id, fields);
    else await add(fields);
  };

  return (
    <FormSheet
      visible={visible}
      title={item ? 'Edit document' : 'New document'}
      onClose={onClose}
      onSubmit={save}
      onDelete={item ? () => remove(item.id) : undefined}
    >
      <Text style={[TEXT_STYLES.label, { marginBottom: SPACING.sm }]}>Type</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginBottom: SPACING.lg }}>
        {DOC_TYPES.map((t) => (
          <Chip key={t.value} label={t.label} selected={type === t.value} onPress={() => setType(t.value)} />
        ))}
      </View>
      <Input
        label={type === 'other' ? 'Name' : 'Name (optional)'}
        value={name}
        onChangeText={setName}
        placeholder={type === 'other' ? 'Trade license' : `Abbu's ${typeLabel(type).toLowerCase()}`}
        maxLength={60}
        autoCapitalize="sentences"
        variant="surface"
      />
      <ExpiryDateInput value={date} onChange={setDate} />
      <Text style={TEXT_STYLES.caption}>You will be reminded 30, 7 and 1 days before. No document number is needed.</Text>
    </FormSheet>
  );
};

export default DocumentForm;
