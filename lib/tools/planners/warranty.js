import { expiryReminders, parseDay } from '../documents';
import { WARRANTY_REMIND_DAYS, warrantyExpiry } from '../warranty';
import { fmt } from '../../../utils/date';

export default function plan({ items = [], now, windowEnd }) {
  const out = [];
  for (const item of items) {
    if (item.kind !== 'warranty') continue;
    const expiry = warrantyExpiry(item.data?.purchase, item.data?.months);
    for (const { before, date } of expiryReminders({ expiry, offsets: WARRANTY_REMIND_DAYS, now, windowEnd })) {
      out.push({
        id: `warranty-${item.id}-${before}`,
        date,
        title: 'Warranty ending soon',
        body: `${item.title || 'A product'} warranty ends in ${before} days (${fmt(parseDay(expiry))}).`,
        url: '/tools/warranty',
      });
    }
  }
  return out;
}
