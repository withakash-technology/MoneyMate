import { formatMinor } from './bazar';

export const GROUP_KIND = 'mess_group';
export const EXPENSE_KIND = 'mess_expense';

export const GROUP_TYPES = [
  { value: 'mess', label: 'Mess' },
  { value: 'tour', label: 'Tour' },
];

// Meal counts are held in hundredths (half meals are common).
export const mealText = (hundredths) => String((Number(hundredths) || 0) / 100);
export const mealsLabel = (hundredths) => `${mealText(hundredths)} ${hundredths === 100 ? 'meal' : 'meals'}`;

// Splits `total` minor units by whole-number weights. The parts always add up
// to the total: leftover paisa go to the largest remainders, and `offset`
// rotates who is first among equals so one person does not always pay them.
export const allocate = (total, weights, offset = 0) => {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map(() => 0);
  const parts = weights.map((w) => Math.floor((total * w) / sum));
  const n = weights.length;
  const order = weights
    .map((w, i) => ({ i, rem: (total * w) % sum, turn: (i - (offset % n) + n) % n }))
    .sort((a, b) => b.rem - a.rem || a.turn - b.turn);
  let left = total - parts.reduce((a, b) => a + b, 0);
  for (let k = 0; left > 0; k += 1, left -= 1) parts[order[k].i] += 1;
  return parts;
};

const byAge = (a, b) => String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id));

// Who paid what, who should bear what. Balance is positive when the member
// gets money back. Meal costs are pooled and shared by meals eaten; with no
// meal counts yet they are left out entirely (`unsplitMeal`).
export const groupSummary = (group, expenses) => {
  const members = group.data.members || [];
  const meals = group.data.meals || {};
  const index = new Map(members.map((m, i) => [m.id, i]));
  const paid = members.map(() => 0);
  const share = members.map(() => 0);
  const weights = members.map((m) => meals[m.id] || 0);
  const totalMeals = weights.reduce((a, b) => a + b, 0);
  let total = 0;
  let mealPool = 0;
  let unsplitMeal = 0;
  let skipped = 0;

  [...expenses].sort(byAge).forEach((e, n) => {
    const { amount_minor: amount, payer_id: payer, split_ids: splitIds = [], by_meals: byMeals } = e.data;
    const among = splitIds.filter((id) => index.has(id));
    if (!index.has(payer) || (!byMeals && !among.length)) { skipped += 1; return; }
    total += amount;
    if (byMeals) {
      if (!totalMeals) { unsplitMeal += amount; return; }
      mealPool += amount;
      paid[index.get(payer)] += amount;
      return;
    }
    paid[index.get(payer)] += amount;
    const ordered = among.map((id) => index.get(id)).sort((a, b) => a - b);
    allocate(amount, ordered.map(() => 1), n).forEach((part, i) => { share[ordered[i]] += part; });
  });

  allocate(mealPool, weights).forEach((part, i) => { share[i] += part; });

  return {
    total,
    mealPool,
    unsplitMeal,
    skipped,
    totalMeals,
    // Shown only, never used in the split.
    mealRate: totalMeals ? Math.round((mealPool * 100) / totalMeals) : 0,
    rows: members.map((m, i) => ({
      id: m.id, name: m.name, meals: weights[i], paid: paid[i], share: share[i], balance: paid[i] - share[i],
    })),
  };
};

// Exact search is 2^n, so very large groups take the simple matching instead.
const EXACT_LIMIT = 16;

// Largest debtor pays largest creditor until everyone is even.
const match = (people) => {
  const debtors = people.filter((p) => p.balance < 0).map((p) => ({ id: p.id, left: -p.balance }));
  const creditors = people.filter((p) => p.balance > 0).map((p) => ({ id: p.id, left: p.balance }));
  const out = [];
  while (debtors.length && creditors.length) {
    debtors.sort((a, b) => b.left - a.left);
    creditors.sort((a, b) => b.left - a.left);
    const [d] = debtors;
    const [c] = creditors;
    const amount = Math.min(d.left, c.left);
    out.push({ from: d.id, to: c.id, amount });
    d.left -= amount;
    c.left -= amount;
    if (!d.left) debtors.shift();
    if (!c.left) creditors.shift();
  }
  return out;
};

// Splits people into as many groups that each sum to zero as possible: every
// extra group saves one transfer.
const zeroGroups = (people) => {
  const n = people.length;
  const size = 2 ** n;
  const sums = new Array(size).fill(0);
  const best = new Array(size).fill(0);
  for (let mask = 1; mask < size; mask += 1) {
    const low = 31 - Math.clz32(mask & -mask);
    sums[mask] = sums[mask & (mask - 1)] + people[low].balance;
    let top = 0;
    for (let i = 0; i < n; i += 1) if (mask & (1 << i)) top = Math.max(top, best[mask ^ (1 << i)]);
    best[mask] = top + (sums[mask] === 0 ? 1 : 0);
  }
  const groups = [];
  let group = [];
  let mask = size - 1;
  while (mask) {
    const want = best[mask] - (sums[mask] === 0 ? 1 : 0);
    let i = 0;
    while (!(mask & (1 << i)) || best[mask ^ (1 << i)] !== want) i += 1;
    group.push(people[i]);
    mask ^= 1 << i;
    if (sums[mask] === 0) { groups.push(group); group = []; }
  }
  return groups;
};

// Fewest "A pays B" transfers that bring every balance to zero.
export const settle = (rows) => {
  const people = rows.filter((r) => r.balance !== 0);
  if (!people.length) return [];
  if (people.length > EXACT_LIMIT) return match(people);
  return zeroGroups(people).flatMap(match);
};

export const memberInUse = (group, expenses, id) =>
  (group.data.meals?.[id] || 0) > 0
  || expenses.some((e) => e.data.payer_id === id || (!e.data.by_meals && (e.data.split_ids || []).includes(id)));

// Plain text for the system share sheet.
export const shareText = (group, expenses, currency) => {
  const summary = groupSummary(group, expenses);
  const money = (m) => formatMinor(m, currency);
  const names = new Map(summary.rows.map((r) => [r.id, r.name]));
  const lines = [group.title, `Total spent: ${money(summary.total)}`];
  if (summary.totalMeals) lines.push(`Meals: ${mealText(summary.totalMeals)}, meal rate: ${money(summary.mealRate)}`);
  lines.push('');
  for (const r of summary.rows) {
    const state = r.balance > 0 ? `gets ${money(r.balance)}` : r.balance < 0 ? `owes ${money(-r.balance)}` : 'is even';
    const meals = summary.totalMeals ? `, ${mealsLabel(r.meals)}` : '';
    lines.push(`${r.name}: paid ${money(r.paid)}, share ${money(r.share)}${meals}, ${state}`);
  }
  const transfers = settle(summary.rows);
  lines.push('', transfers.length ? 'Who pays whom' : 'Nothing to settle');
  for (const t of transfers) lines.push(`${names.get(t.from)} pays ${names.get(t.to)} ${money(t.amount)}`);
  if (summary.unsplitMeal) lines.push('', `Meal cost of ${money(summary.unsplitMeal)} is not split yet (no meal counts).`);
  return lines.join('\n');
};
