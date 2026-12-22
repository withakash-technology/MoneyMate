import { dayInMonth, monthKey, shiftMonth } from './bills-vault';

export const PERSON_KIND = 'household_person';
export const ABSENCE_KIND = 'household_absence';
export const ADVANCE_KIND = 'household_advance';
export const PAYMENT_KIND = 'household_payment';

export const ROLES = [
  { value: 'maid', label: 'Bua', icon: 'home-outline' },
  { value: 'driver', label: 'Driver', icon: 'car-outline' },
  { value: 'tutor', label: 'Tutor', icon: 'school-outline' },
  { value: 'other', label: 'Other', icon: 'person-outline' },
];
export const roleOf = (value) => ROLES.find((r) => r.value === value) || ROLES[ROLES.length - 1];

// A pay day early in the month pays the month before; a late one pays its own.
export const PREVIOUS_MONTH_UNTIL = 15;
export const salaryMonthFor = (payMonth, payDay) => (payDay <= PREVIOUS_MONTH_UNTIL ? shiftMonth(payMonth, -1) : payMonth);
export const payDateFor = (salaryMonth, payDay) =>
  dayInMonth(payDay <= PREVIOUS_MONTH_UNTIL ? shiftMonth(salaryMonth, 1) : salaryMonth, payDay);

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => `${monthKey(d)}-${pad(d.getDate())}`;

const of = (records, personId) => records.filter((r) => r.data.person_id === personId);
export const paymentFor = (payments, personId, month) => of(payments, personId).find((p) => p.data.month === month) || null;

// The month to open a person on: last month if it is still to be paid and its
// pay day had not already gone by when the person was added, else this month.
export const defaultMonth = (person, payments, now = new Date()) => {
  const current = monthKey(now);
  const previous = shiftMonth(current, -1);
  if (paymentFor(payments, person.id, previous) || !person.created_at) return current;
  const added = new Date(person.created_at);
  const addedDay = new Date(added.getFullYear(), added.getMonth(), added.getDate());
  return payDateFor(previous, person.data.pay_day) >= addedDay ? previous : current;
};

// Salary maths for one person and one month, all in minor units. Absent days
// cost money only when the person has that turned on; without a fixed amount
// per day the salary is taken as 30 days, rounded once on the total.
export const monthSummary = ({ person, month, absences = [], advances = [], payments = [] }) => {
  const salary = person.data.salary_minor || 0;
  const absentDates = [
    ...new Set(of(absences, person.id).map((a) => a.data.date).filter((d) => d.startsWith(`${month}-`))),
  ].sort();
  const absentCount = absentDates.length;
  const list = of(advances, person.id)
    .filter((a) => a.data.month === month)
    .sort((a, b) => String(a.data.date).localeCompare(String(b.data.date)));
  const advanceTotal = list.reduce((sum, a) => sum + a.data.amount_minor, 0);
  let deduction = 0;
  if (person.data.deduct_absence && absentCount) {
    const fixed = person.data.per_day_minor;
    deduction = Math.min(salary, fixed > 0 ? fixed * absentCount : Math.round((salary * absentCount) / 30));
  }
  const left = salary - deduction - advanceTotal;
  return {
    salary,
    absentDates,
    absentCount,
    deduction,
    advances: list,
    advanceTotal,
    payable: Math.max(0, left),
    excess: Math.max(0, -left),
    payment: paymentFor(payments, person.id, month),
  };
};
