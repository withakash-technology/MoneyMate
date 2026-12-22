import { KIND, nextOccurrence, toDay } from '../countdown';

const HOUR = 9;

// One reminder at 9:00 the day before and one on the day.
export default function plan({ items = [], now = new Date(), windowEnd } = {}) {
  const out = [];
  for (const item of items) {
    if (item.kind !== KIND) continue;
    const { date: day, yearly } = item.data || {};
    const date = nextOccurrence(day, yearly, now);
    if (!date) continue;
    const title = item.title || 'Countdown';
    const at = (offset) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset, HOUR);
    for (const [offset, tag, heading, body] of [
      [-1, 'before', 'Tomorrow', `${title} is tomorrow.`],
      [0, 'day', 'Today', `${title} is today.`],
    ]) {
      const fire = at(offset);
      if (fire > now && (!windowEnd || fire < windowEnd)) {
        out.push({ id: `countdown-${item.id}-${toDay(date)}-${tag}`, date: fire, title: heading, body, url: '/tools/countdown' });
      }
    }
  }
  return out;
}
