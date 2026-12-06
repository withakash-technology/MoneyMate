import { advanceRecurring, safeParse, toISO } from '../utils/date';
import { uuidFrom } from '../utils/uuid';

// The series' own anchor day (see advanceRecurring).
const anchorDayOf = (r) => safeParse(r.start_date || r.next_due_date).getDate();

// auto_post is 1/0 in SQLite rows and boolean on store objects; null or
// undefined (old rows) means automatic.
export const isRemindOnly = (r) => r.auto_post === 0 || r.auto_post === false;

// The occurrence after the rule's current next_due_date (used by "Skip" and
// after "Pay now" for remind-only bills).
export const nextDueAfter = (r) => {
  const cur = r.next_due_date ? safeParse(r.next_due_date) : safeParse(r.start_date);
  return advanceRecurring(cur, r.frequency, anchorDayOf(r));
};

// Turn every recurring rule that is due into transactions, and work out the
// updated rules (next due date moved forward, deactivated once ended).
//
// Entries get a DETERMINISTIC id derived from (rule, due time). If two
// devices open the app on the same day and both generate this month's rent,
// they generate the same id, so the cloud and the merge keep one row instead
// of two.
export const computeDueRecurring = (recurringList = [], today = new Date()) => {
  const now = safeParse(today);
  const created = [];
  const updated = [];

  for (const r of recurringList) {
    if (!r.is_active) continue;
    // Remind-only bills never create transactions on their own; they keep
    // their next_due_date until the user pays (Pay now) or skips them.
    if (isRemindOnly(r)) continue;
    const endDate = r.end_date ? safeParse(r.end_date) : null;
    let nextDue = r.next_due_date ? safeParse(r.next_due_date) : safeParse(r.start_date);
    if (!nextDue) continue;

    // Entries due before the end date are still owed even if the app wasn't
    // opened until after it passed — generate up to min(now, end date).
    const limit = endDate && endDate.getTime() < now.getTime() ? endDate : now;
    const anchorDay = anchorDayOf(r);

    let mutableR = { ...r };
    let didChange = false;
    while (nextDue.getTime() <= limit.getTime()) {
      created.push({
        id: uuidFrom(`${r.id}|${toISO(nextDue)}`),
        type: r.type,
        amount_minor: r.amount_minor,
        title: r.title,
        note: r.note || null,
        category_id: r.category_id || null,
        // Without this the entry had no profile and showed up in EVERY
        // profile's ledger.
        profile_id: r.profile_id || null,
        recurring_id: r.id,
        // The "transaction time" is when the recurring entry was due,
        // not now-when-the-loop-ran. created_at carries that meaning now
        // that the separate `date` column has been retired.
        created_at: toISO(nextDue),
        updated_at: new Date().toISOString(),
      });
      nextDue = advanceRecurring(nextDue, r.frequency, anchorDay);
      mutableR = { ...mutableR, next_due_date: toISO(nextDue), updated_at: new Date().toISOString() };
      didChange = true;
    }
    // Nothing more can come due once the next date is past the end date.
    if (endDate && nextDue.getTime() > endDate.getTime()) {
      mutableR = { ...mutableR, is_active: false, updated_at: new Date().toISOString() };
      didChange = true;
    }
    if (didChange) updated.push(mutableR);
  }
  return { created, updated };
};

// When a paused rule is switched back on, skip the occurrences that fell
// during the pause — otherwise the next run would back-fill every one of
// them at once. Returns the first occurrence that is still in the future.
export const nextFutureDue = (r, now = new Date()) => {
  const ref = safeParse(now);
  const anchorDay = anchorDayOf(r);
  let next = r.next_due_date ? safeParse(r.next_due_date) : safeParse(r.start_date);
  while (next.getTime() <= ref.getTime()) {
    next = advanceRecurring(next, r.frequency, anchorDay);
  }
  return next;
};
