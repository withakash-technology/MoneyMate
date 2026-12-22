import { reminderDate } from '../notes';

// One reminder per note that has a future reminder time. The note text stays
// out of the notification, only its title is shown.
export default function plan({ items = [], now, windowEnd }) {
  const out = [];
  for (const item of items) {
    if (item.kind !== 'notes') continue;
    const date = reminderDate(item);
    if (!date || date <= now || date >= windowEnd) continue;
    out.push({
      id: `notes-${item.id}`,
      date,
      title: item.title || 'Note',
      body: 'Reminder for your note.',
      url: '/tools/notes',
    });
  }
  return out;
}
