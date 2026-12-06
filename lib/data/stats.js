import { monthRange, safeParse, format } from '../../utils/date';

// All sums are integer minor units; only the final figures are divided by
// 100 for display, so totals are exact.
const major = (minor) => minor / 100;
const when = (t) => safeParse(t.created_at);

export const computeMonthlyStats = (transactions, categories, month = new Date()) => {
  const { start, end } = monthRange(month);
  const inMonth = transactions.filter((t) => { const d = when(t); return d >= start && d <= end; });
  let income = 0;
  let expense = 0;
  const byCat = new Map();
  const days = end.getDate();
  const daily = Array.from({ length: days }, () => 0);
  for (const t of inMonth) {
    if (t.type === 'income') income += t.amount_minor;
    else if (t.type === 'expense') {
      expense += t.amount_minor;
      const key = t.category_id || 'uncategorized';
      byCat.set(key, (byCat.get(key) || 0) + t.amount_minor);
      daily[when(t).getDate() - 1] += t.amount_minor;
    }
  }
  const byCategory = [...byCat.entries()].map(([category_id, amount]) => {
    const cat = categories.find((c) => c.id === category_id);
    return {
      category_id,
      name: cat?.name || 'Uncategorized',
      color: cat?.color || '#6B7280',
      icon: cat?.icon || 'pricetag-outline',
      amount: major(amount),
    };
  }).sort((a, b) => b.amount - a.amount);
  const dailyTrend = daily.map((v, i) => ({
    day: i + 1,
    label: format(new Date(start.getFullYear(), start.getMonth(), i + 1), 'd'),
    value: major(v),
  }));
  return { income: major(income), expense: major(expense), net: major(income - expense), byCategory, dailyTrend, count: inMonth.length };
};

export const computeMultiMonthStats = (transactions, months = 6, ref = new Date()) => {
  const out = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const d = new Date(ref.getFullYear(), ref.getMonth() - i, 1);
    const { start, end } = monthRange(d);
    let income = 0;
    let expense = 0;
    for (const t of transactions) {
      const dt = when(t);
      if (dt < start || dt > end) continue;
      if (t.type === 'income') income += t.amount_minor;
      else if (t.type === 'expense') expense += t.amount_minor;
    }
    out.push({ month: d, label: format(d, 'MMM'), income: major(income), expense: major(expense) });
  }
  return out;
};
