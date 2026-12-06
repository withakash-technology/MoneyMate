import { buildAdoptionPlan, hasGuestData } from '../lib/guestMigration';

const USER = 'user-1';

const guestDefault = { id: 'g-def', user_id: null, name: 'Personal', is_default: true };
const guestOffice = { id: 'g-office', user_id: null, name: 'Office', is_default: false };
const cloudDefault = { id: 'c-def', user_id: USER, name: 'Personal', is_default: true };

const defaultCat = { id: 'cat-default', name: 'Food', is_default: true, type: 'expense' };
const customCat = { id: 'cat-custom', name: 'Pets', is_default: false, type: 'expense', profile_id: 'g-def' };

describe('hasGuestData', () => {
  test('false when the guest only ever saw the seeded defaults', () => {
    expect(
      hasGuestData({ transactions: [], recurring: [], categories: [defaultCat], profiles: [guestDefault] })
    ).toBe(false);
  });

  test('true for a transaction, a recurring entry, a custom category or an extra profile', () => {
    const empty = { transactions: [], recurring: [], categories: [], profiles: [] };
    expect(hasGuestData({ ...empty, transactions: [{ id: 't' }] })).toBe(true);
    expect(hasGuestData({ ...empty, recurring: [{ id: 'r' }] })).toBe(true);
    expect(hasGuestData({ ...empty, categories: [customCat] })).toBe(true);
    expect(hasGuestData({ ...empty, profiles: [guestOffice] })).toBe(true);
  });

  test('tolerates missing tables', () => {
    expect(hasGuestData({})).toBe(false);
  });
});

describe('buildAdoptionPlan', () => {
  const local = {
    profiles: [guestDefault, guestOffice],
    transactions: [
      { id: 't1', profile_id: 'g-def', amount: 10 },
      { id: 't2', profile_id: 'g-office', amount: 20 },
      { id: 't3', profile_id: null, amount: 30 },
    ],
    categories: [defaultCat, customCat],
    recurring: [{ id: 'r1', profile_id: 'g-def' }],
    activeProfileId: 'g-def',
  };

  const plan = buildAdoptionPlan({ local, cloudProfiles: [cloudDefault], userId: USER });

  test('merges the guest default profile into the account default (no second default)', () => {
    const defaults = plan.profiles.filter((p) => p.is_default);
    expect(defaults).toHaveLength(1);
    expect(defaults[0].id).toBe('c-def');
  });

  test('re-points rows of the guest default profile at the account default', () => {
    expect(plan.transactions.find((t) => t.id === 't1').profile_id).toBe('c-def');
    expect(plan.recurring[0].profile_id).toBe('c-def');
    expect(plan.categories.find((c) => c.id === 'cat-custom').profile_id).toBe('c-def');
    expect(plan.activeProfileId).toBe('c-def');
  });

  test('other guest profiles survive as owned, non-default profiles', () => {
    const office = plan.profiles.find((p) => p.id === 'g-office');
    expect(office).toMatchObject({ user_id: USER, is_default: false });
    expect(plan.transactions.find((t) => t.id === 't2').profile_id).toBe('g-office');
  });

  test('rows with no profile stay unscoped', () => {
    expect(plan.transactions.find((t) => t.id === 't3').profile_id).toBeNull();
  });

  test('never uploads shared default categories or the cloud profiles it already has', () => {
    const tables = plan.actions.map((a) => `${a.table}:${a.data.id}`);
    expect(tables).not.toContain('categories:cat-default');
    expect(tables).not.toContain('profiles:c-def');
    expect(tables).toEqual(
      expect.arrayContaining([
        'profiles:g-office',
        'categories:cat-custom',
        'recurring_transactions:r1',
        'transactions:t1',
        'transactions:t2',
        'transactions:t3',
      ])
    );
    expect(plan.actions.every((a) => a.type === 'upsert')).toBe(true);
  });

  test('keeps the default categories locally so the UI is complete before the first pull', () => {
    expect(plan.categories.map((c) => c.id)).toEqual(['cat-default', 'cat-custom']);
  });

  test('does not mutate its input', () => {
    expect(local.transactions[0].profile_id).toBe('g-def');
    expect(local.profiles[1].user_id).toBeNull();
  });
});
