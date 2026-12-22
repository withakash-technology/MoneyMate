import { dayKey } from '../documents';
import {
  PLAN_DAYS, LOW_STOCK_HOUR, normalizeTimes, doseKey, isActiveOn, isTaken, isLowStock,
} from '../medicine';

// Dose reminders for the next 7 days (skipping doses already marked taken and
// days outside the course), plus one low stock reminder per low spell.
export default function plan({ items = [], now, windowEnd }) {
  const out = [];
  for (const item of items) {
    if (item.kind !== 'medicine') continue;
    const data = item.data || {};
    const name = item.title || 'Medicine';

    for (let i = 0; i < PLAN_DAYS; i += 1) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      const day = dayKey(d);
      if (!isActiveOn(data, day)) continue;
      for (const time of normalizeTimes(data.times)) {
        const [h, m] = time.split(':').map(Number);
        const date = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
        if (date <= now || date >= windowEnd || isTaken(data, doseKey(day, time))) continue;
        out.push({
          id: `medicine-${item.id}-${day}-${time}`,
          date,
          title: 'Time for your medicine',
          body: data.dose ? `${name}, ${data.dose}` : name,
          url: '/tools/medicine',
        });
      }
    }

    // Fixed to the first 10:00 after it ran low, so it is not repeated daily.
    const since = data.low_since ? new Date(data.low_since) : null;
    if (!since || Number.isNaN(since.getTime()) || !isLowStock(data, now)) continue;
    const fire = new Date(since.getFullYear(), since.getMonth(), since.getDate(), LOW_STOCK_HOUR);
    if (fire <= since) fire.setDate(fire.getDate() + 1);
    if (fire > now && fire < windowEnd && (!data.end || dayKey(fire) <= data.end)) {
      out.push({
        id: `medicine-low-${item.id}`,
        date: fire,
        title: 'Medicine running low',
        body: `${name}: ${data.stock} left.`,
        url: '/tools/medicine',
      });
    }
  }
  return out;
}
