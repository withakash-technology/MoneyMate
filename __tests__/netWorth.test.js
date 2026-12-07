import { computeNetWorth } from '../lib/netWorth';

describe('computeNetWorth', () => {
  const wallets = [
    { id: 'a', is_archived: false },
    { id: 'b', is_archived: false },
    { id: 'old', is_archived: true },
  ];

  it('adds wallets, what people owe you, and subtracts what you owe', () => {
    const n = computeNetWorth({
      wallets,
      balances: { a: 100000, b: 50000, old: 999999 },
      pabo: 30000,
      dibo: 20000,
    });
    expect(n.assets).toBe(150000); // archived wallet excluded
    expect(n.total).toBe(160000);
    expect(n.owedToYou).toBe(30000);
    expect(n.owedByYou).toBe(20000);
  });

  it('can be negative when debts exceed money', () => {
    const n = computeNetWorth({ wallets: [{ id: 'a', is_archived: false }], balances: { a: 1000 }, dibo: 5000 });
    expect(n.total).toBe(-4000);
  });

  it('handles empty input', () => {
    expect(computeNetWorth().total).toBe(0);
  });
});
