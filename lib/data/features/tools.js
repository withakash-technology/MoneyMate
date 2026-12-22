import { uuid } from '../../../utils/uuid';
import { saveRow, removeRow } from '../../db/write';
import { parseJson } from '../../db/tables';

// Storage for the daily-use tools. Every record is { id, kind, title, data,
// due_date }; `data` is a plain object and each tool owns its own shape.
// Account-wide: tools are not split by money profile.
export const toToolItem = (r) => ({ ...r, data: parseJson(r.data) });

export const toolsFeature = {
  name: 'tools',
  create: ({ db, withOwner, nowISO, changed }) => {
    const add = async (kind, input = {}) => {
      if (!kind) throw new Error('kind is required');
      const row = withOwner({
        id: uuid(), kind, title: String(input.title || '').trim(), data: JSON.stringify(input.data || {}),
        due_date: input.due_date || null, created_at: nowISO(), updated_at: nowISO(),
      });
      await saveRow(db, 'tool_items', row);
      changed('tools');
      return toToolItem(row);
    };

    // `data` is merged into the stored object; pass a key as null to clear it.
    const update = async (id, patch = {}) => {
      const cur = await db.get('SELECT * FROM tool_items WHERE id = ?', [id]);
      if (!cur) return undefined;
      const next = { ...cur, updated_at: nowISO() };
      if (patch.title !== undefined) next.title = String(patch.title).trim();
      if (patch.due_date !== undefined) next.due_date = patch.due_date || null;
      if (patch.data !== undefined) next.data = JSON.stringify({ ...parseJson(cur.data), ...patch.data });
      await saveRow(db, 'tool_items', next);
      changed('tools');
      return toToolItem(next);
    };

    const remove = async (id) => {
      await removeRow(db, 'tool_items', id);
      changed('tools');
      return true;
    };

    const snapshot = async () => ({
      items: (await db.all('SELECT * FROM tool_items ORDER BY created_at DESC')).map(toToolItem),
    });

    return { api: { add, update, remove }, snapshot };
  },
};
