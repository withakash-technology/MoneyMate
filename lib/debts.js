// Pure helpers for Dena-Paona (lend/borrow tracking). No React, no DB.
// Balance = lent - got_back - borrowed + paid_back (minor units).
// Positive = Pabo (they owe me), negative = Dibo (I owe them).
export const DEBT_KINDS = ['lent', 'borrowed', 'got_back', 'paid_back'];

export const KIND_LABELS = {
  lent: 'Dilam',
  borrowed: 'Nilam',
  got_back: 'Ferot pelam',
  paid_back: 'Ferot dilam',
};

// lent +, paid_back +, borrowed -, got_back -
export const balanceDelta = (kind, amountMinor) => {
  const a = Number(amountMinor) || 0;
  if (kind === 'lent' || kind === 'paid_back') return a;
  if (kind === 'borrowed' || kind === 'got_back') return -a;
  return 0;
};

// Effect on a wallet: lent -amt, borrowed +amt, got_back +amt, paid_back -amt.
export const walletDelta = (kind, amountMinor) => {
  const a = Number(amountMinor) || 0;
  if (kind === 'borrowed' || kind === 'got_back') return a;
  if (kind === 'lent' || kind === 'paid_back') return -a;
  return 0;
};

export const personBalance = (entries, personId) =>
  entries.reduce((s, e) => (e.person_id === personId ? s + balanceDelta(e.kind, e.amount_minor) : s), 0);

export const computeBalances = (people, entries) => {
  const balances = {};
  for (const p of people) balances[p.id] = 0;
  for (const e of entries) {
    if (e.person_id in balances) balances[e.person_id] += balanceDelta(e.kind, e.amount_minor);
  }
  let pabo = 0;
  let dibo = 0;
  for (const id of Object.keys(balances)) {
    if (balances[id] > 0) pabo += balances[id];
    else if (balances[id] < 0) dibo += -balances[id];
  }
  return { balances, pabo, dibo };
};

// Entry that brings the balance to zero, or null when already settled.
export const settlementFor = (balance) => {
  if (!balance) return null;
  return balance > 0
    ? { kind: 'got_back', amount_minor: balance }
    : { kind: 'paid_back', amount_minor: -balance };
};

// Biggest absolute balance first; settled people last, then by name.
export const sortPeople = (people, balances) =>
  [...people].sort((a, b) => {
    const ba = Math.abs(balances[a.id] || 0);
    const bb = Math.abs(balances[b.id] || 0);
    if ((ba === 0) !== (bb === 0)) return ba === 0 ? 1 : -1;
    if (bb !== ba) return bb - ba;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });

export const filterPeople = (people, query) => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return people;
  return people.filter((p) => String(p.name || '').toLowerCase().includes(q) || String(p.phone || '').includes(q));
};

const plainAmount = (minor) => {
  const m = Math.abs(Math.round(Number(minor) || 0));
  const whole = String(Math.floor(m / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const frac = m % 100;
  return frac ? `${whole}.${String(frac).padStart(2, '0')}` : whole;
};

export const reminderMessage = (name, amountMinor) =>
  `${`Assalamu alaikum ${name || ''}`.trim()}, apnar kache amar ${plainAmount(amountMinor)} taka pabo. Doya kore ferot din.`;

// Bangladesh numbers -> international digits without "+", or null.
export const normalizeBdPhone = (phone) => {
  let d = String(phone || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  if (d.startsWith('00')) d = d.slice(2);
  if (!d.startsWith('880')) {
    if (d.startsWith('0')) d = `88${d}`;
    else if (/^1\d{9}$/.test(d)) d = `880${d}`;
  }
  return /^8801\d{9}$/.test(d) ? d : null;
};

export const whatsappUrl = (phone, text) => {
  const n = normalizeBdPhone(phone);
  return n ? `whatsapp://send?phone=${n}&text=${encodeURIComponent(text)}` : null;
};

// Entries with a due date whose person still has an outstanding balance in the
// same direction. Settlement entries (got_back/paid_back) are never listed.
export const dueDebtsForReminders = (snapshot) => {
  const { people = [], entries = [], balances = {} } = snapshot || {};
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const out = [];
  for (const e of entries) {
    if (!e.due_date || e.kind === 'got_back' || e.kind === 'paid_back') continue;
    const bal = balances[e.person_id] || 0;
    if (!bal) continue;
    const direction = e.kind === 'lent' ? 'pabo' : 'dibo';
    if ((direction === 'pabo') !== (bal > 0)) continue;
    out.push({
      id: e.id,
      person_name: names[e.person_id] || '',
      due_date: e.due_date,
      amount_minor: Math.min(e.amount_minor, Math.abs(bal)),
      direction,
    });
  }
  return out.sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
};

// Earliest outstanding due date for one person (for list hints).
export const nextDueFor = (snapshot, personId) => {
  const byId = Object.fromEntries((snapshot.entries || []).map((e) => [e.id, e]));
  const hit = dueDebtsForReminders(snapshot).find((d) => byId[d.id]?.person_id === personId);
  return hit ? hit.due_date : null;
};
