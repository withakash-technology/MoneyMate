import { noteTitle, searchNotes, pickDay, pickTime } from '../../lib/tools/notes';
import plan from '../../lib/tools/planners/notes';

const now = new Date(2026, 11, 22, 12, 30);
const windowEnd = new Date(2027, 0, 21);
const note = (id, remindAt, over = {}) => ({
  id, kind: 'notes', title: 'Gas bill', updated_at: '2026-12-01T00:00:00Z',
  data: { text: 'secret text', remind_at: remindAt ? remindAt.toISOString() : null }, ...over,
});

test('a note without a title takes its first line', () => {
  expect(noteTitle('  ', '\n  Buy rice  \nand oil')).toBe('Buy rice');
  expect(noteTitle('', '   ')).toBe('');
});

test('search matches title and text, newest first', () => {
  const items = [note('a', null), note('b', null, { title: 'Ammu', data: { text: 'gas cylinder' }, updated_at: '2026-12-05T00:00:00Z' })];
  expect(searchNotes(items, 'GAS').map((i) => i.id)).toEqual(['b', 'a']);
  expect(searchNotes(items, 'ammu').map((i) => i.id)).toEqual(['b']);
  expect(searchNotes(items, 'nothing')).toEqual([]);
});

test('picking a day and a time', () => {
  expect(pickDay(null, new Date(2026, 11, 25, 12, 30), now)).toEqual(new Date(2026, 11, 25, 9));
  expect(pickDay(null, new Date(2026, 11, 22), now)).toEqual(new Date(2026, 11, 22, 13));
  expect(pickDay(null, new Date(2026, 11, 22), new Date(2026, 11, 22, 23, 10))).toEqual(new Date(2026, 11, 22, 23, 59));
  expect(pickDay(new Date(2026, 11, 25, 18, 5), new Date(2026, 11, 30), now)).toEqual(new Date(2026, 11, 30, 18, 5));
  expect(pickTime(new Date(2026, 11, 25, 9), new Date(2000, 0, 1, 20, 15))).toEqual(new Date(2026, 11, 25, 20, 15));
});

test('planner: one reminder per future note inside the window, without the text', () => {
  const items = [
    note('a', new Date(2026, 11, 23, 8)),
    note('b', new Date(2026, 11, 23, 8)),
    note('past', new Date(2026, 11, 22, 12)),
    note('far', new Date(2027, 2, 1)),
    note('none', null),
  ];
  const out = plan({ items, now, windowEnd });
  expect(out.map((r) => r.id)).toEqual(['notes-a', 'notes-b']);
  expect(out[0]).toMatchObject({ title: 'Gas bill', url: '/tools/notes' });
  expect(out[0].body).not.toContain('secret');
});
