import { toCloud, upsertRow, TABLES } from './tables';
import { enqueue } from '../sync/outbox';

// Every local change goes through here so the row and its outbox entry are
// written in one transaction: either both happen or neither does.
export const saveRow = (db, table, row) =>
  db.transaction(async () => {
    await upsertRow(db, table, row);
    await enqueue(db, {
      table,
      recordId: row[TABLES[table].pk],
      op: 'upsert',
      payload: toCloud(table, row),
    });
    return row;
  });

export const removeRow = (db, table, id) =>
  db.transaction(async () => {
    await db.run(`DELETE FROM ${table} WHERE ${TABLES[table].pk} = ?`, [id]);
    await enqueue(db, { table, recordId: id, op: 'delete' });
  });
