import { calculateJakat, walletTotals, toForm, NISAB_GRAMS, BHORI_GRAMS, DEFAULT_FORM } from '../../lib/tools/jakat';

const form = (patch) => ({ ...DEFAULT_FORM, ...patch });

describe('jakat', () => {
  test('full worked example, silver nisab', () => {
    const r = calculateJakat(form({
      gold: '2', goldPrice: '150,000', silver: '10', silverPrice: '2000',
      cash: '50000', bank: '100000', mobile: '5000', investments: '25000', receivable: '10000', debts: '40000',
    }));
    expect(r.error).toBeNull();
    expect(r.lines.gold).toBe(30000000);
    expect(r.lines.silver).toBe(2000000);
    expect(r.assets).toBe(51000000);
    expect(r.net).toBe(47000000);
    expect(r.nisab).toBe(10500000); // 52.5 bhori x 2,000
    expect(r.reached).toBe(true);
    expect(r.jakat).toBe(1175000); // 11,750
  });

  test('nisab weights are 7.5 bhori of gold and 52.5 bhori of silver', () => {
    expect(NISAB_GRAMS.gold / BHORI_GRAMS).toBeCloseTo(7.5, 10);
    expect(NISAB_GRAMS.silver / BHORI_GRAMS).toBeCloseTo(52.5, 10);
  });

  test('exactly at nisab is due, one paisa below is not', () => {
    const at = calculateJakat(form({ silverPrice: '2000', cash: '105000' }));
    expect(at.reached).toBe(true);
    expect(at.jakat).toBe(262500); // 2,625
    const below = calculateJakat(form({ silverPrice: '2000', cash: '104999.99' }));
    expect(below.reached).toBe(false);
    expect(below.jakat).toBe(0);
  });

  test('gold basis uses the gold price', () => {
    const r = calculateJakat(form({ basis: 'gold', goldPrice: '150000', cash: '500000' }));
    expect(r.nisab).toBe(112500000);
    expect(r.reached).toBe(false);
  });

  test('grams and per-gram prices', () => {
    const r = calculateJakat(form({ weightUnit: 'gram', priceUnit: 'gram', gold: '10', goldPrice: '12000', silverPrice: '200' }));
    expect(r.lines.gold).toBe(12000000);
    expect(r.nisab).toBe(12247200); // 612.36 g x 200
  });

  test('weight and price units can differ', () => {
    const r = calculateJakat(form({ weightUnit: 'gram', gold: '23.328', goldPrice: '150000', silverPrice: '2000' }));
    expect(r.lines.gold).toBe(30000000); // 23.328 g is 2 bhori
  });

  test('ana fractions of a bhori', () => {
    const r = calculateJakat(form({ gold: '1.0625', goldPrice: '160000', silverPrice: '2000' }));
    expect(r.lines.gold).toBe(17000000);
  });

  test('debts larger than assets give nothing due', () => {
    const r = calculateJakat(form({ silverPrice: '2000', cash: '100', debts: '500' }));
    expect(r.net).toBe(-40000);
    expect(r.jakat).toBe(0);
  });

  test('rounds jakat to the nearest paisa', () => {
    expect(calculateJakat(form({ silverPrice: '1', cash: '100.30' })).jakat).toBe(251);
  });

  test.each([
    [{ cash: '100' }, "Enter today's silver price to work out the nisab"],
    [{ basis: 'gold', silverPrice: '2000' }, "Enter today's gold price to work out the nisab"],
    [{ gold: '2', silverPrice: '2000' }, "Enter today's gold price"],
    [{ silver: '2' }, "Enter today's silver price"],
    [{ silverPrice: '2000', cash: 'abc' }, 'Check the amount for cash'],
    [{ silverPrice: '2000', gold: '-1' }, 'Check the gold weight'],
  ])('%p -> %s', (patch, error) => expect(calculateJakat(form(patch)).error).toBe(error));

  test('toForm keeps only known text fields', () => {
    expect(toForm({ cash: '5', junk: '1', bank: 7 })).toEqual({ ...DEFAULT_FORM, cash: '5' });
    expect(toForm(undefined)).toEqual(DEFAULT_FORM);
  });
});

describe('wallet totals', () => {
  const wallets = [
    { id: 'c', name: 'Cash', kind: 'cash' },
    { id: 'b', name: 'bKash', kind: 'bkash' },
    { id: 'n', name: 'Nagad', kind: 'nagad' },
    { id: 'k', name: 'DBBL', kind: 'bank' },
    { id: 'card', name: 'Card', kind: 'card' },
    { id: 'usd', name: 'Dollars', kind: 'bank', currency: 'USD' },
    { id: 'old', name: 'Old', kind: 'cash', is_archived: true },
    { id: 'o', name: 'Box', kind: 'other' },
  ];
  const balances = { c: 100, b: 200, n: 300, k: 400, card: -500, usd: 600, old: 700, o: 800 };

  test('groups by kind and reports what it leaves out', () => {
    expect(walletTotals(wallets, balances, 'BDT')).toEqual({
      cash: 900, bank: 400, mobile: 500,
      counted: ['Cash', 'bKash', 'Nagad', 'DBBL', 'Box'],
      skipped: [{ name: 'Card', reason: 'below zero' }, { name: 'Dollars', reason: 'in USD' }],
    });
  });
  test('no wallets yet', () => {
    expect(walletTotals(undefined, undefined)).toEqual({ cash: 0, bank: 0, mobile: 0, counted: [], skipped: [] });
  });
});
