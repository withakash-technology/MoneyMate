import { fmtTime } from '../../../utils/date';
import { PRAYERS, getDayTimes, normalizeSettings, pickSettingsItem, shiftDay } from '../namaz';

const DAYS = 7;
const URL = '/tools/namaz';
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;

// Prayer, Sehri and Iftar reminders for the next 7 days. Everything is off
// until the user turns it on, so no settings record means no reminders.
export default function plan({ items = [], now = new Date(), windowEnd } = {}) {
  const item = pickSettingsItem(items);
  if (!item) return [];
  const s = normalizeSettings(item.data);
  const out = [];
  const limit = new Date(now.getTime() + DAYS * 86400000);
  const push = (id, date, title, body) => {
    if (date > now && date < limit && (!windowEnd || date < windowEnd)) out.push({ id, date, title, body, url: URL });
  };

  // One extra day on each side, so a phone set to another timezone still gets
  // a full week of Bangladesh times.
  for (let i = -1; i <= DAYS + 1; i += 1) {
    const day = shiftDay(now, i);
    const key = dayKey(day);
    const times = getDayTimes(day, s);

    for (const prayer of PRAYERS) {
      if (!s.remind[prayer.key]) continue;
      // The Iftar reminder already covers Maghrib.
      if (prayer.key === 'maghrib' && s.iftarRemind) continue;
      push(`namaz-${prayer.key}-${key}`, times[prayer.key], `${prayer.name} time`,
        `${prayer.name} is at ${fmtTime(times[prayer.key])} in ${s.district}.`);
    }
    if (s.sehriRemind) {
      push(`namaz-sehri-${key}`, new Date(times.sehriEnd.getTime() - s.sehriRemindBefore * 60000), 'Sehri ends soon',
        `Sehri ends at ${fmtTime(times.sehriEnd)} in ${s.district}.`);
    }
    if (s.iftarRemind) {
      push(`namaz-iftar-${key}`, times.iftar, 'Iftar time',
        `Iftar is at ${fmtTime(times.iftar)} in ${s.district}.`);
    }
  }
  return out;
}
