import React, { useState } from 'react';
import { Text } from 'react-native';
import { ToolScreen, Group, ItemRow } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';
import Button from '../../components/ui/Button';
import MedicineForm, { timeLabel } from '../../components/tools/medicine/MedicineForm';
import DoseRow from '../../components/tools/medicine/DoseRow';
import { useDoses, useNow } from '../../components/tools/medicine/useDoses';
import { useTool } from '../../lib/tools/useTool';
import { dosesForDay, isLowStock, normalizeTimes } from '../../lib/tools/medicine';
import { dayKey, parseDay } from '../../lib/tools/documents';
import { COLORS, SPACING, TEXT_STYLES } from '../../constants/theme';
import { fmt } from '../../utils/date';

const schedule = (item, today) => {
  const d = item.data || {};
  let period = '';
  if (d.end && d.end < today) period = `Finished ${fmt(parseDay(d.end))}`;
  else if (d.start > today) period = `Starts ${fmt(parseDay(d.start))}`;
  else if (d.end) period = `Until ${fmt(parseDay(d.end))}`;
  return [[d.dose, normalizeTimes(d.times).map(timeLabel).join(', ')].filter(Boolean).join(', '), period]
    .filter(Boolean)
    .join('\n');
};

export default function MedicineScreen() {
  const { items, add, update, remove } = useTool('medicine');
  const [form, setForm] = useState({ open: false, item: null });
  const now = useNow();
  const { take, undo } = useDoses(items, update);
  const today = dayKey(now);
  const doses = dosesForDay(items, now);
  const low = items.filter((i) => isLowStock(i.data, now));

  const openAdd = () => setForm({ open: true, item: null });

  return (
    <ToolScreen title="Medicine" footer={items.length ? <Button title="Add medicine" onPress={openAdd} /> : null}>
      {!items.length ? (
        <EmptyState
          icon="medkit-outline"
          title="No medicines yet"
          subtitle="Add a medicine to get a reminder at each dose time."
          action={<Button title="Add medicine" onPress={openAdd} fullWidth={false} />}
        />
      ) : (
        <>
          {low.length ? (
            <Group title="Running low" padded>
              <Text style={[TEXT_STYLES.body, { color: COLORS.warning }]}>
                {low.map((i) => `${i.title}: ${i.data.stock} left`).join('\n')}
              </Text>
            </Group>
          ) : null}
          <Group title="Today">
            {doses.length ? doses.map((dose) => (
              <DoseRow key={`${dose.item.id} ${dose.key}`} dose={dose} now={now} onTake={() => take(dose)} onUndo={() => undo(dose)} />
            )) : (
              <Text style={[TEXT_STYLES.bodySmall, { padding: SPACING.lg }]}>No doses today.</Text>
            )}
          </Group>
          <Group title="Medicines">
            {items.map((item) => (
              <ItemRow
                key={item.id}
                title={item.title}
                subtitle={schedule(item, today)}
                value={item.data?.stock != null ? `${item.data.stock} left` : ''}
                valueColor={isLowStock(item.data, now) ? COLORS.warning : undefined}
                onPress={() => setForm({ open: true, item })}
              />
            ))}
          </Group>
          <Text style={TEXT_STYLES.caption}>
            Reminders are set for the next 7 days. Open the app at least once a week to keep them coming.
          </Text>
        </>
      )}
      <MedicineForm
        visible={form.open}
        item={form.item}
        onClose={() => setForm((f) => ({ ...f, open: false }))}
        add={add}
        update={update}
        remove={remove}
      />
    </ToolScreen>
  );
}
