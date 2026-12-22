import { ID_PREFIX } from '../reminders';
import { logError } from '../log';
import billsVault from './planners/bills-vault';
import household from './planners/household';
import notes from './planners/notes';
import medicine from './planners/medicine';
import documents from './planners/documents';
import warranty from './planners/warranty';
import countdown from './planners/countdown';
import namaz from './planners/namaz';
import bike from './planners/bike';

// How far ahead tool reminders are scheduled, and how many at most (Android
// limits the number of pending alarms per app).
export const TOOL_WINDOW_DAYS = 30;
export const TOOL_MAX = 200;

const PLANNERS = [billsVault, household, notes, medicine, documents, warranty, countdown, namaz, bike];

// Pure: every tool's reminders inside the window, soonest first.
export const planToolReminders = ({ items = [], now = new Date(), planners = PLANNERS } = {}) => {
  const windowEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + TOOL_WINDOW_DAYS);
  const out = [];
  for (const plan of planners) {
    try {
      for (const r of plan({ items, now, windowEnd }) || []) {
        if (r.date > now && r.date < windowEnd) out.push({ ...r, id: r.id.startsWith(ID_PREFIX) ? r.id : `${ID_PREFIX}${r.id}` });
      }
    } catch (e) {
      // One broken tool must not silence every other reminder.
      logError('tools.reminders', e);
    }
  }
  return out.sort((a, b) => a.date - b.date).slice(0, TOOL_MAX);
};
