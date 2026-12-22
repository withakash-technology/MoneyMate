// Pay day reminders at 9:00, skipped when that month's salary is already
// recorded as paid. Pure, see docs/tools-contract.md.
import { PAYMENT_KIND, PERSON_KIND, paymentFor, salaryMonthFor } from '../household';
import { dayInMonth, monthDate, monthKey, shiftMonth } from '../bills-vault';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export default function plan({ items = [], now = new Date(), windowEnd }) {
  const out = [];
  const payments = items.filter((i) => i.kind === PAYMENT_KIND);
  const current = monthKey(now);
  for (const person of items) {
    if (person.kind !== PERSON_KIND || !person.data?.pay_day) continue;
    const payDay = person.data.pay_day;
    // Two months ahead: 30 days can reach past a short month.
    for (let i = 0; i <= 2; i += 1) {
      const payMonth = shiftMonth(current, i);
      const salaryMonth = salaryMonthFor(payMonth, payDay);
      if (paymentFor(payments, person.id, salaryMonth)) continue;
      const day = dayInMonth(payMonth, payDay);
      const date = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0, 0, 0);
      if (date <= now || (windowEnd && date >= windowEnd)) continue;
      out.push({
        id: `salary-${person.id}-${salaryMonth}`,
        date,
        title: `Pay day: ${person.title}`,
        body: `${MONTHS[monthDate(salaryMonth).getMonth()]} salary is due today.`,
        url: '/tools/household',
      });
    }
  }
  return out;
}
