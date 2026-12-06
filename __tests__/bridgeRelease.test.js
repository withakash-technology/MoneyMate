import { requiresReinstall } from '../lib/updates';
import { buildBackup, backupFileName, BACKUP_FORMAT } from '../lib/backup';
import { supabase } from '../lib/supabase';
import { refreshThenSync, getRefreshError } from '../lib/syncManager';

describe('requiresReinstall', () => {
  test('a higher major version needs the reinstall flow', () => {
    expect(requiresReinstall('1.6.2', '2.0.0')).toBe(true);
    expect(requiresReinstall('1.9.9', '10.0.0')).toBe(true);
  });
  test('same major (or older) is a normal in-place update', () => {
    expect(requiresReinstall('2.0.0', '2.1.0')).toBe(false);
    expect(requiresReinstall('1.6.1', '1.6.2')).toBe(false);
    expect(requiresReinstall('2.0.0', '1.6.2')).toBe(false);
  });
});

describe('buildBackup', () => {
  const tables = {
    profiles: [{ id: 'p1' }],
    categories: [{ id: 'c-default', is_default: true }, { id: 'c1', is_default: false }],
    recurring_transactions: [{ id: 'r1' }],
    transactions: [{ id: 't1' }, { id: 't2' }],
    user_settings: { currency: 'BDT' },
    pending_queue: [{ id: 'q1', type: 'insert', table: 'transactions' }],
  };

  test('contains every table plus metadata and the pending queue', () => {
    const b = buildBackup({ tables, userId: 'u1', appVersion: '1.6.2', now: new Date('2026-12-06T10:00:00Z') });
    expect(b.format).toBe(BACKUP_FORMAT);
    expect(b.user_id).toBe('u1');
    expect(b.exported_at).toBe('2026-12-06T10:00:00.000Z');
    expect(b.tables.transactions).toHaveLength(2);
    expect(b.tables.profiles).toEqual([{ id: 'p1' }]);
    expect(b.tables.user_settings).toEqual({ currency: 'BDT' });
    expect(b.pending_queue).toHaveLength(1);
  });

  test('shared default categories are left out (they live in the cloud)', () => {
    const b = buildBackup({ tables });
    expect(b.tables.categories.map((c) => c.id)).toEqual(['c1']);
  });

  test('tolerates empty input and survives a JSON round trip', () => {
    const b = buildBackup({ tables: {} });
    expect(JSON.parse(JSON.stringify(b)).tables.transactions).toEqual([]);
  });

  test('file name carries the date', () => {
    expect(backupFileName(new Date(2026, 11, 6))).toBe('MoneyMate-backup-20261206.json');
  });
});

describe('refreshThenSync', () => {
  test('a failed token refresh is reported, and cleared once refresh works again', async () => {
    supabase.auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } });
    supabase.auth.refreshSession.mockResolvedValueOnce({ error: { message: 'Invalid Refresh Token' } });
    await refreshThenSync();
    expect(getRefreshError()?.message).toBe('Invalid Refresh Token');

    supabase.from.mockReturnValue({ select: () => ({ eq: async () => ({ data: [], error: null }) }) });
    supabase.auth.refreshSession.mockResolvedValueOnce({ error: null });
    await refreshThenSync();
    expect(getRefreshError()).toBeNull();
  });
});
