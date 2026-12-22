import React, { useMemo, useState } from 'react';
import { ToolScreen, Group, ItemRow } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import NoteForm from '../../components/tools/notes/NoteForm';
import { useTool } from '../../lib/tools/useTool';
import { firstLine, reminderDate, searchNotes } from '../../lib/tools/notes';
import { fmt, fmtTime } from '../../utils/date';
import { COLORS } from '../../constants/theme';

// The first line of the text, unless the title was taken from it.
const subtitle = (item) => {
  const line = firstLine(item.data?.text);
  return line && !line.startsWith(item.title) ? line : `Edited ${fmt(item.updated_at)}`;
};

const upcoming = (item, now) => {
  const at = reminderDate(item);
  return at && at > now ? `${fmt(at, 'MMM d')}, ${fmtTime(at)}` : '';
};

export default function NotesScreen() {
  const { items, add, update, remove } = useTool('notes');
  const [query, setQuery] = useState('');
  const [form, setForm] = useState({ open: false, item: null });
  const found = useMemo(() => searchNotes(items, query), [items, query]);
  const now = new Date();

  const openAdd = () => setForm({ open: true, item: null });

  return (
    <ToolScreen title="Notes" footer={items.length ? <Button title="Add note" onPress={openAdd} /> : null}>
      {!items.length ? (
        <EmptyState
          icon="document-text-outline"
          title="No notes yet"
          subtitle="Write things down, with a reminder if you need one."
          action={<Button title="Add note" onPress={openAdd} fullWidth={false} />}
        />
      ) : (
        <>
          <Input value={query} onChangeText={setQuery} placeholder="Search notes" leftIcon="search-outline" variant="surface" />
          {found.length ? (
            <Group>
              {found.map((item) => (
                <ItemRow
                  key={item.id}
                  title={item.title}
                  subtitle={subtitle(item)}
                  value={upcoming(item, now)}
                  valueColor={COLORS.textSecondary}
                  onPress={() => setForm({ open: true, item })}
                />
              ))}
            </Group>
          ) : (
            <EmptyState icon="search-outline" title="No notes found" />
          )}
        </>
      )}
      <NoteForm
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
