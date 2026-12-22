import React, { useMemo, useState } from 'react';
import { ToolScreen, Group, ItemRow } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';
import Button from '../../components/ui/Button';
import DocumentForm from '../../components/tools/documents/DocumentForm';
import { useTool } from '../../lib/tools/useTool';
import { documentRows, expiryStatus, daysLabel, typeLabel, parseDay } from '../../lib/tools/documents';
import { COLORS } from '../../constants/theme';
import { fmt } from '../../utils/date';

const SECTIONS = [
  { status: 'expired', title: 'Expired', color: () => COLORS.danger },
  { status: 'soon', title: 'Expiring soon', color: () => COLORS.warning },
  { status: 'ok', title: 'Later', color: () => COLORS.textSecondary },
];

export default function DocumentsScreen() {
  const { items, add, update, remove } = useTool('documents');
  const [form, setForm] = useState({ open: false, item: null });
  const today = new Date().toDateString();
  const rows = useMemo(() => documentRows(items), [items, today]);

  const openAdd = () => setForm({ open: true, item: null });

  return (
    <ToolScreen title="Document expiry" footer={items.length ? <Button title="Add document" onPress={openAdd} /> : null}>
      {!items.length ? (
        <EmptyState
          icon="card-outline"
          title="No documents yet"
          subtitle="Add your passport, license or tax token and get a reminder before it expires."
          action={<Button title="Add document" onPress={openAdd} fullWidth={false} />}
        />
      ) : SECTIONS.map(({ status, title, color }) => {
        const list = rows.filter((r) => expiryStatus(r.days) === status);
        if (!list.length) return null;
        return (
          <Group key={status} title={title}>
            {list.map(({ item, expiry, days }) => {
              const type = typeLabel(item.data?.type);
              const date = parseDay(expiry);
              const when = date ? `${days < 0 ? 'expired on' : 'expires'} ${fmt(date)}` : 'no expiry date';
              return (
                <ItemRow
                  key={item.id}
                  title={item.title}
                  subtitle={item.title === type ? `${when[0].toUpperCase()}${when.slice(1)}` : `${type}, ${when}`}
                  value={daysLabel(days)}
                  valueColor={color()}
                  onPress={() => setForm({ open: true, item })}
                />
              );
            })}
          </Group>
        );
      })}
      <DocumentForm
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
