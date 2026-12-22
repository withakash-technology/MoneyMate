import React, { useState } from 'react';
import { ToolScreen, Group, ItemRow, FormSheet, DateField } from '../../components/tools/ToolKit';
import ToggleRow from '../../components/tools/namaz/ToggleRow';
import { ensureNotifications, NOTIFICATIONS_OFF } from '../../components/tools/namaz/notify';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import Input from '../../components/ui/Input';
import { useToast } from '../../components/ui/Toast';
import { useTool } from '../../lib/tools/useTool';
import { KIND, daysLabel, parseDay, sortCountdowns, toDay } from '../../lib/tools/countdown';
import { fmt } from '../../utils/date';
import { COLORS } from '../../constants/theme';

export default function CountdownScreen() {
  const { items, add, update, remove } = useTool(KIND);
  const { show } = useToast();
  const [form, setForm] = useState(null); // null = closed
  const [open, setOpen] = useState(false);

  const rows = sortCountdowns(items, new Date());
  const upcoming = rows.filter((r) => r.days >= 0);
  const past = rows.filter((r) => r.days < 0);

  const openForm = (item) => {
    setForm(item
      ? { id: item.id, title: item.title, date: parseDay(item.data?.date), yearly: !!item.data?.yearly }
      : { id: null, title: '', date: null, yearly: false });
    setOpen(true);
  };
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const save = async () => {
    const title = form.title.trim();
    if (!title) throw new Error('Enter a title');
    if (!form.date) throw new Error('Pick a date');
    const date = parseDay(toDay(form.date));
    const fields = { title, data: { date: toDay(date), yearly: form.yearly }, due_date: date.toISOString() };
    if (form.id) await update(form.id, fields);
    else await add(fields);
    if (!(await ensureNotifications())) show(NOTIFICATIONS_OFF, { variant: 'warning' });
  };

  const row = (r) => (
    <ItemRow
      key={r.id}
      title={r.title}
      subtitle={`${fmt(r.date, 'EEE, d MMM yyyy')}${r.data.yearly ? ', every year' : ''}`}
      value={daysLabel(r.days)}
      valueColor={r.days === 0 ? COLORS.primary : undefined}
      onPress={() => openForm(r)}
    />
  );

  return (
    <ToolScreen title="Countdown" footer={rows.length ? <Button title="Add date" onPress={() => openForm(null)} /> : null}>
      {!rows.length ? (
        <EmptyState
          icon="hourglass-outline"
          title="No dates yet"
          subtitle="Count the days to a birthday, anniversary, exam or trip. You get a reminder the day before and on the day."
          action={<Button title="Add date" fullWidth={false} onPress={() => openForm(null)} />}
        />
      ) : null}
      {upcoming.length ? <Group title="Coming up">{upcoming.map(row)}</Group> : null}
      {past.length ? <Group title="Passed">{past.map(row)}</Group> : null}

      <FormSheet
        visible={open}
        title={form?.id ? 'Edit date' : 'New date'}
        onClose={() => setOpen(false)}
        onSubmit={save}
        onDelete={form?.id ? () => remove(form.id) : undefined}
      >
        {form ? (
          <>
            <Input variant="surface" label="Title" value={form.title} onChangeText={(title) => set({ title })} placeholder="Ammu's birthday" autoCapitalize="sentences" maxLength={80} />
            <DateField label="Date" value={form.date} onChange={(date) => set({ date })} />
            <ToggleRow plain title="Repeat every year" subtitle="For birthdays and anniversaries. The year you pick does not matter for reminders." value={form.yearly} onChange={(yearly) => set({ yearly })} />
          </>
        ) : null}
      </FormSheet>
    </ToolScreen>
  );
}
