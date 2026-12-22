import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import Input from '../../ui/Input';
import Chip from '../../ui/Chip';
import { FormSheet, DateField } from '../ToolKit';
import { useToast } from '../../ui/Toast';
import { askForReminders } from '../documents/askForReminders';
import { SPACING, TEXT_STYLES } from '../../../constants/theme';
import { dayKey, parseDay, noonISO } from '../../../lib/tools/documents';
import { MAX_TIMES, normalizeTimes, parseCount, timeOf, lowSince } from '../../../lib/tools/medicine';
import { fmtTime } from '../../../utils/date';

export const timeLabel = (time) => {
  const [h, m] = time.split(':').map(Number);
  return fmtTime(new Date(2000, 0, 1, h, m));
};

const countText = (n) => (n == null ? '' : String(n));

const MedicineForm = ({ visible, item, onClose, add, update, remove }) => {
  const { show } = useToast();
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [times, setTimes] = useState([]);
  const [start, setStart] = useState(dayKey(new Date()));
  const [end, setEnd] = useState(null);
  const [stock, setStock] = useState('');
  const [perDose, setPerDose] = useState('1');
  const [startStock, setStartStock] = useState('');

  useEffect(() => {
    if (!visible) return;
    const d = item?.data || {};
    setName(item?.title || '');
    setDose(d.dose || '');
    setTimes(normalizeTimes(d.times));
    setStart(d.start || dayKey(new Date()));
    setEnd(d.end || null);
    setStock(countText(d.stock));
    setStartStock(countText(d.stock));
    setPerDose(countText(d.per_dose) || '1');
  }, [visible, item?.id]);

  const addTime = (date) => {
    if (date) setTimes((list) => normalizeTimes([...list, timeOf(date)]));
  };

  const save = async () => {
    const title = name.trim();
    if (!title) throw new Error('Enter the medicine name');
    if (!times.length) throw new Error('Add at least one time');
    if (end && end < start) throw new Error('The end date is before the start date');
    const count = stock.trim() ? parseCount(stock) : null;
    if (stock.trim() && count == null) throw new Error('Enter the stock as a number, or leave it empty');
    const each = perDose.trim() ? parseCount(perDose) : 1;
    if (!each) throw new Error('Enter the amount per dose');

    await askForReminders(show);
    const data = { dose: dose.trim(), times, start, end, per_dose: each };
    // Stock is written only when edited here, so it cannot undo a "Taken".
    if (!item || stock !== startStock) data.stock = count;
    const merged = { ...(item?.data || {}), ...data };
    data.low_since = lowSince(merged);
    const fields = { title, data, due_date: end ? noonISO(end) : null };
    if (item) await update(item.id, fields);
    else await add(fields);
  };

  return (
    <FormSheet
      visible={visible}
      title={item ? 'Edit medicine' : 'New medicine'}
      onClose={onClose}
      onSubmit={save}
      onDelete={item ? () => remove(item.id) : undefined}
    >
      <Input label="Name" value={name} onChangeText={setName} placeholder="Napa 500" maxLength={60} autoCapitalize="words" variant="surface" />
      <Input label="Dose" value={dose} onChangeText={setDose} placeholder="1 tablet after food" maxLength={80} autoCapitalize="sentences" variant="surface" />

      {times.length ? (
        <>
          <Text style={[TEXT_STYLES.label, { marginBottom: SPACING.sm }]}>Times (tap to remove)</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginBottom: SPACING.sm }}>
            {times.map((t) => (
              <Chip key={t} label={timeLabel(t)} icon="close" onPress={() => setTimes((list) => list.filter((x) => x !== t))} />
            ))}
          </View>
        </>
      ) : null}
      {times.length < MAX_TIMES ? (
        <DateField label={times.length ? 'Another time' : 'Time'} mode="time" value={null} onChange={addTime} placeholder="Add a time" />
      ) : null}

      <DateField label="Start date" value={parseDay(start)} onChange={(d) => d && setStart(dayKey(d))} />
      <DateField label="End date" value={parseDay(end)} onChange={(d) => setEnd(d ? dayKey(d) : null)} clearable placeholder="No end date" />
      <Input label="Stock you have (optional)" value={stock} onChangeText={setStock} placeholder="30" keyboardType="decimal-pad" maxLength={8} variant="surface" />
      <Input
        label="Amount per dose"
        value={perDose}
        onChangeText={setPerDose}
        keyboardType="decimal-pad"
        maxLength={8}
        variant="surface"
        hint="How much stock one dose uses, for example 1 or 0.5"
      />
    </FormSheet>
  );
};

export default MedicineForm;
