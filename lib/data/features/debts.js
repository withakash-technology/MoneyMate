import { uuid } from '../../../utils/uuid';
import { parseAmountInput } from '../../money';
import { saveRow, removeRow } from '../../db/write';
import { DEBT_KINDS, computeBalances, personBalance, settlementFor } from '../../debts';

const amountMinor = (input) => {
  if (input.amount_minor != null) {
    const m = Math.round(Number(input.amount_minor));
    if (!Number.isSafeInteger(m) || m <= 0) throw new Error('Invalid amount');
    return m;
  }
  const m = parseAmountInput(input.amountText == null ? '' : String(input.amountText));
  if (m == null || m <= 0) throw new Error('Invalid amount');
  return m;
};

// Dena-Paona. Debt entries are neither income nor expense: they live in their
// own tables and never touch `transactions`.
export const debtsFeature = {
  name: 'debts',
  create: ({ db, withOwner, nowISO, changed, activeProfileId: metaActiveProfileId }) => {
    // Same fallback the store snapshot uses: the stored choice, else the default profile.
    const activeProfileId = async () => {
      const id = await metaActiveProfileId();
      if (id && (await db.get('SELECT 1 AS x FROM profiles WHERE id = ?', [id]))) return id;
      const d = (await db.get('SELECT id FROM profiles WHERE is_default = 1 LIMIT 1')) || (await db.get('SELECT id FROM profiles ORDER BY created_at LIMIT 1'));
      return d ? d.id : null;
    };
    const getPerson = (id) => db.get('SELECT * FROM people WHERE id = ?', [id]);

    const addPerson = async (input) => {
      const name = String(input.name || '').trim();
      if (!name) throw new Error('Name is required');
      const row = withOwner({
        id: uuid(), profile_id: input.profile_id || (await activeProfileId()) || null, name,
        phone: String(input.phone || '').trim() || null, note: input.note || null, created_at: nowISO(), updated_at: nowISO(),
      });
      await saveRow(db, 'people', row);
      changed('debts');
      return row;
    };

    const updatePerson = async (id, patch) => {
      const cur = await getPerson(id);
      if (!cur) return undefined;
      const { id: _i, user_id, profile_id, ...rest } = patch;
      const next = { ...cur, ...rest, updated_at: nowISO() };
      if (!String(next.name || '').trim()) throw new Error('Name is required');
      next.name = String(next.name).trim();
      await saveRow(db, 'people', next);
      changed('debts');
      return next;
    };

    const deletePerson = async (id) => {
      const entries = await db.all('SELECT id FROM debt_entries WHERE person_id = ?', [id]);
      for (const e of entries) await removeRow(db, 'debt_entries', e.id);
      await removeRow(db, 'people', id);
      changed('debts');
    };

    const addEntry = async (input) => {
      const person = await getPerson(input.personId);
      if (!person) throw new Error('Person not found');
      if (!DEBT_KINDS.includes(input.kind)) throw new Error('Invalid kind');
      const row = withOwner({
        id: uuid(), profile_id: person.profile_id, person_id: person.id, wallet_id: input.walletId || null,
        kind: input.kind, amount_minor: amountMinor(input), note: input.note || null,
        entry_date: input.entryDate || nowISO(), due_date: input.dueDate || null, created_at: nowISO(), updated_at: nowISO(),
      });
      await saveRow(db, 'debt_entries', row);
      changed('debts');
      return row;
    };

    const updateEntry = async (id, patch) => {
      const cur = await db.get('SELECT * FROM debt_entries WHERE id = ?', [id]);
      if (!cur) return undefined;
      const next = { ...cur, updated_at: nowISO() };
      if (patch.kind !== undefined) {
        if (!DEBT_KINDS.includes(patch.kind)) throw new Error('Invalid kind');
        next.kind = patch.kind;
      }
      if (patch.amountText !== undefined || patch.amount_minor !== undefined) next.amount_minor = amountMinor(patch);
      if (patch.walletId !== undefined) next.wallet_id = patch.walletId || null;
      if (patch.note !== undefined) next.note = patch.note || null;
      if (patch.entryDate !== undefined) next.entry_date = patch.entryDate || cur.entry_date;
      if (patch.dueDate !== undefined) next.due_date = patch.dueDate || null;
      await saveRow(db, 'debt_entries', next);
      changed('debts');
      return next;
    };

    const deleteEntry = async (id) => { await removeRow(db, 'debt_entries', id); changed('debts'); };

    // Adds the balancing got_back / paid_back entry. Returns null if already settled.
    const settle = async (personId, opts = {}) => {
      const entries = await db.all('SELECT * FROM debt_entries WHERE person_id = ?', [personId]);
      const s = settlementFor(personBalance(entries, personId));
      if (!s) return null;
      return addEntry({ personId, kind: s.kind, amount_minor: s.amount_minor, walletId: opts.walletId, note: opts.note || 'Settled', entryDate: opts.entryDate });
    };

    const snapshot = async () => {
      const active = await activeProfileId();
      const scope = (r) => !active || !r.profile_id || r.profile_id === active;
      const people = (await db.all('SELECT * FROM people ORDER BY created_at')).filter(scope);
      const ids = new Set(people.map((p) => p.id));
      const entries = (await db.all('SELECT * FROM debt_entries ORDER BY entry_date DESC, created_at DESC')).filter((e) => ids.has(e.person_id));
      const { balances, pabo, dibo } = computeBalances(people, entries);
      return { people, entries, balances, pabo, dibo };
    };

    return { api: { addPerson, updatePerson, deletePerson, addEntry, updateEntry, deleteEntry, settle }, snapshot };
  },
};
