// Reminders for saved bills: the day before and on the due day at 9:00.
// A month that is marked paid gets none. Pure, see docs/tools-contract.md.
import { BILL_KIND, dayInMonth, isPaid, monthKey, shiftMonth } from '../bills-vault';

const at9 = (d, offset = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset, 9, 0, 0, 0);

export default function plan({ items = [], now = new Date(), windowEnd }) {
  const out = [];
  const current = monthKey(now);
  for (const bill of items) {
    if (bill.kind !== BILL_KIND || !bill.data?.due_day) continue;
    // Two months ahead covers the whole window, including "day before" the 1st.
    for (let i = 0; i <= 2; i += 1) {
      const month = shiftMonth(current, i);
      if (isPaid(bill, month)) continue;
      const due = dayInMonth(month, bill.data.due_day);
      const slots = [
        { key: 'before', date: at9(due, -1), title: `${bill.title} bill is due tomorrow` },
        { key: 'due', date: at9(due), title: `${bill.title} bill is due today` },
      ];
      for (const s of slots) {
        if (s.date <= now || (windowEnd && s.date >= windowEnd)) continue;
        out.push({
          id: `bill-${bill.id}-${month}-${s.key}`,
          date: s.date,
          title: s.title,
          body: 'Open Bill vault to pay it or mark it paid.',
          url: '/tools/bills-vault',
        });
      }
    }
  }
  return out;
}
