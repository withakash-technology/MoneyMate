import { DOC_REMIND_DAYS, expiryReminders, parseDay } from '../documents';
import { fmt } from '../../../utils/date';

export default function plan({ items = [], now, windowEnd }) {
  const out = [];
  for (const item of items) {
    if (item.kind !== 'documents') continue;
    const expiry = item.data?.expiry;
    for (const { before, date } of expiryReminders({ expiry, offsets: DOC_REMIND_DAYS, now, windowEnd })) {
      const when = before === 1 ? 'tomorrow' : `in ${before} days`;
      out.push({
        id: `documents-${item.id}-${before}`,
        date,
        title: 'Document expiring',
        body: `${item.title || 'A document'} expires ${when} (${fmt(parseDay(expiry))}).`,
        url: '/tools/documents',
      });
    }
  }
  return out;
}
