import { buildBackup, backupFileName, importBackup, BACKUP_FORMAT } from '../lib/backup';
import { saveRow } from '../lib/db/write';
import { counts } from '../lib/sync/outbox';
import { makeTestDb } from './helpers/sqliteTestAdapter';

// Shape written by the 1.6.2 bridge release (amount as a plain number).
const legacy = (over = {}) => ({
  format: BACKUP_FORMAT, format_version: 1, user_id: 'u1',
  tables: {
    profiles: [{ id: 'p1', user_id: 'u1', name: 'Personal', is_default: true, monthly_budget: 500, alert_threshold: 80, mode: 'salary', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }],
    categories: [], recurring_transactions: [],
    transactions: [
      { id: 't1', profile_id: 'p1', category_id: 'gone-cat', type: 'expense', amount: 19.99, title: 'Lunch', created_at: '2026-02-01T10:00:00Z', updated_at: '2026-02-01T10:00:00Z' },
      { id: 't2', profile_id: 'missing-profile', type: 'expense', amount: 5, title: 'Orphan', created_at: '2026-02-01T10:00:00Z', updated_at: '2026-02-01T10:00:00Z' },
    ],
    user_settings: null,
  },
  ...over,
});

describe('backup', () => {
  test('buildBackup leaves out shared default categories and survives JSON', () => {
    const b = buildBackup({ tables: { categories: [{ id: 'd', is_default: true }, { id: 'c' }] }, userId: 'u1' });
    expect(b.tables.categories.map((c) => c.id)).toEqual(['c']);
    expect(JSON.parse(JSON.stringify(b)).format).toBe(BACKUP_FORMAT);
    expect(backupFileName(new Date(2026, 11, 6))).toBe('MoneyMate-backup-20261206.json');
  });

  test('import adds only missing rows, converts amounts exactly, and queues them for the cloud', async () => {
    const db = await makeTestDb();
    const r = await importBackup(db, legacy(), { userId: 'u1' });
    expect(r.added).toMatchObject({ profiles: 1, transactions: 1 });
    expect(r.skipped).toBe(1); // orphan whose profile does not exist
    const t = await db.get('SELECT * FROM transactions WHERE id = ?', ['t1']);
    expect(t.amount_minor).toBe(1999);
    expect(t.category_id).toBeNull(); // dangling category reference dropped
    expect((await counts(db)).pending).toBe(2);
    // second run adds nothing
    expect((await importBackup(db, legacy(), { userId: 'u1' })).added.transactions).toBe(0);
  });

  test('rows already on the device are never overwritten', async () => {
    const db = await makeTestDb();
    await importBackup(db, legacy(), { userId: 'u1' });
    await saveRow(db, 'transactions', { id: 't1', user_id: 'u1', profile_id: 'p1', type: 'expense', amount_minor: 5000, title: 'Edited', created_at: '2026-02-01T10:00:00Z', updated_at: '2026-03-01T00:00:00Z' });
    await importBackup(db, legacy(), { userId: 'u1' });
    expect((await db.get('SELECT title FROM transactions WHERE id = ?', ['t1'])).title).toBe('Edited');
  });

  test('dry run reports counts but writes nothing', async () => {
    const db = await makeTestDb();
    const r = await importBackup(db, legacy(), { userId: 'u1', dryRun: true });
    expect(r.added.transactions).toBe(1);
    expect((await db.get('SELECT COUNT(*) AS n FROM transactions')).n).toBe(0);
  });

  test('rejects another account\'s backup and non-backup files', async () => {
    const db = await makeTestDb();
    await expect(importBackup(db, legacy({ user_id: 'someone-else' }), { userId: 'u1' })).rejects.toThrow('different account');
    await expect(importBackup(db, { hello: 'world' }, { userId: 'u1' })).rejects.toThrow('not a MoneyMate backup');
  });
});
