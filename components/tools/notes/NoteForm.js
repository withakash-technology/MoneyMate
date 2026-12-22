import React, { useEffect, useState } from 'react';
import Input from '../../ui/Input';
import { FormSheet, DateField } from '../ToolKit';
import { useToast } from '../../ui/Toast';
import { askForReminders } from '../documents/askForReminders';
import { TITLE_MAX, TEXT_MAX, noteTitle, reminderDate, pickDay, pickTime } from '../../../lib/tools/notes';

// Add (item null) or edit one note.
const NoteForm = ({ visible, item, onClose, add, update, remove }) => {
  const { show } = useToast();
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [remind, setRemind] = useState(null);

  useEffect(() => {
    if (!visible) return;
    setTitle(item?.title || '');
    setText(item?.data?.text || '');
    setRemind(reminderDate(item));
  }, [visible, item?.id]);

  const save = async () => {
    const name = noteTitle(title, text);
    if (!name) throw new Error('Write a title or some text');
    const remindAt = remind ? remind.toISOString() : null;
    const changed = remindAt !== (reminderDate(item)?.toISOString() || null);
    if (remind && changed && remind <= new Date()) throw new Error('Pick a reminder time in the future');
    if (remind && remind > new Date()) await askForReminders(show);
    const fields = { title: name, data: { text, remind_at: remindAt }, due_date: remindAt };
    if (item) await update(item.id, fields);
    else await add(fields);
  };

  return (
    <FormSheet
      visible={visible}
      title={item ? 'Edit note' : 'New note'}
      onClose={onClose}
      onSubmit={save}
      onDelete={item ? () => remove(item.id) : undefined}
    >
      <Input label="Title" value={title} onChangeText={setTitle} maxLength={TITLE_MAX} autoCapitalize="sentences" variant="surface" />
      <Input
        label="Note"
        value={text}
        onChangeText={setText}
        maxLength={TEXT_MAX}
        multiline
        autoCapitalize="sentences"
        autoCorrect
        variant="surface"
        inputStyle={{ minHeight: 140 }}
      />
      <DateField
        label="Remind me on"
        value={remind}
        onChange={(d) => setRemind(d ? pickDay(remind, d) : null)}
        clearable
        placeholder="No reminder"
      />
      {remind ? (
        <DateField label="Remind me at" mode="time" value={remind} onChange={(d) => d && setRemind(pickTime(remind, d))} />
      ) : null}
    </FormSheet>
  );
};

export default NoteForm;
