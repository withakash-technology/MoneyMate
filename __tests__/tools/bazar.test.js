import { boughtSummary, expenseParams, formatMinor, optionalAmount, sortBazar } from '../../lib/tools/bazar';

const item = (id, data) => ({ id, title: id, data });

test('total adds only ticked items that have a price, without float drift', () => {
  const items = [
    item('a', { bought: true, price_minor: 10 }),
    item('b', { bought: true, price_minor: 20 }),
    item('c', { bought: true, price_minor: null }),
    item('d', { bought: false, price_minor: 5000 }),
  ];
  expect(boughtSummary(items)).toEqual({ count: 3, unpriced: 1, total: 30 });
});

test('unticked items come first, keeping their order', () => {
  const items = [item('a', { bought: true }), item('b', {}), item('c', { bought: false })];
  expect(sortBazar(items).map((i) => i.id)).toEqual(['b', 'c', 'a']);
});

test('an empty price is fine, a bad one is not', () => {
  expect(optionalAmount('  ')).toEqual({ ok: true, minor: null });
  expect(optionalAmount('1,200.5')).toEqual({ ok: true, minor: 120050 });
  expect(optionalAmount('abc').ok).toBe(false);
});

test('expense params carry exact plain text, and no amount when there is none', () => {
  expect(expenseParams(12050, 'Bazar')).toEqual({ type: 'expense', title: 'Bazar', amount: '120.5' });
  expect(expenseParams(null, 'DESCO')).toEqual({ type: 'expense', title: 'DESCO' });
});

test('paisa are shown only when present', () => {
  expect(formatMinor(120000, 'BDT')).toBe('৳1,200');
  expect(formatMinor(12050, 'BDT')).toBe('৳120.50');
});
