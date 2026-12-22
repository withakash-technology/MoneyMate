import { latestServices } from '../bike';
import { parseDay, toDay } from '../countdown';

const HOUR = 9;
const EARLY_DAYS = 3;

// Service due by date: a nudge a few days before and one on the day. Due by
// km cannot be scheduled ahead; the screen shows it instead.
export default function plan({ items = [], now = new Date(), windowEnd } = {}) {
  const out = [];
  for (const service of latestServices(items)) {
    const due = parseDay(service.data?.next_date);
    if (!due) continue;
    const what = service.title || 'Service';
    for (const [offset, tag, body] of [
      [-EARLY_DAYS, 'soon', `${what} is due in ${EARLY_DAYS} days.`],
      [0, 'due', `${what} is due today.`],
    ]) {
      const fire = new Date(due.getFullYear(), due.getMonth(), due.getDate() + offset, HOUR);
      if (fire > now && (!windowEnd || fire < windowEnd)) {
        out.push({ id: `bike-${service.id}-${toDay(due)}-${tag}`, date: fire, title: 'Bike service', body, url: '/tools/bike' });
      }
    }
  }
  return out;
}
