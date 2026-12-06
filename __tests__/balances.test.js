import { computeBalances, totalBalance, openingForTarget } from '../lib/balances';

const W = (id, o = {}) => ({ id, profile_id: 'p1', opening_balance_minor: 0, is_default: 0, is_archived: 0, ...o });
const wallets = [W('cash', { is_default: 1, opening_balance_minor: 10000 }), W('bkash', { opening_balance_minor: 500 })];
const tx = (o) => ({ profile_id: 'p1', wallet_id: null, to_wallet_id: null, ...o });

describe('computeBalances', () => {
  test('income and expense; null wallet counts toward the default wallet', () => {
    const b = computeBalances({ wallets, transactions: [
      tx({ type: 'income', amount_minor: 2000 }),
      tx({ type: 'expense', amount_minor: 750, wallet_id: 'bkash' }),
      tx({ type: 'expense', amount_minor: 300 }),
    ] });
    expect(b).toEqual({ cash: 11700, bkash: -250 });
  });

  test('transfers move money between wallets and net to zero overall', () => {
    const b = computeBalances({ wallets, transactions: [tx({ type: 'transfer', amount_minor: 4000, wallet_id: 'cash', to_wallet_id: 'bkash' })] });
    expect(b).toEqual({ cash: 6000, bkash: 4500 });
    expect(b.cash + b.bkash).toBe(10500);
  });

  test('transfer with null from-wallet leaves the default wallet', () => {
    const b = computeBalances({ wallets, transactions: [tx({ type: 'transfer', amount_minor: 100, to_wallet_id: 'bkash' })] });
    expect(b).toEqual({ cash: 9900, bkash: 600 });
  });

  test('debt effects only apply when a wallet is set', () => {
    const debts = [
      { kind: 'lent', amount_minor: 1000, wallet_id: 'cash' },
      { kind: 'borrowed', amount_minor: 400, wallet_id: 'bkash' },
      { kind: 'got_back', amount_minor: 300, wallet_id: 'cash' },
      { kind: 'paid_back', amount_minor: 100, wallet_id: 'bkash' },
      { kind: 'lent', amount_minor: 9999, wallet_id: null },
    ];
    expect(computeBalances({ wallets, debts })).toEqual({ cash: 9300, bkash: 800 });
  });

  test('archived wallets keep their balance but are left out of the total', () => {
    const ws = [...wallets, W('old', { is_archived: 1, opening_balance_minor: 7000 })];
    const b = computeBalances({ wallets: ws });
    expect(b.old).toBe(7000);
    expect(totalBalance(ws, b)).toBe(10500);
  });

  test('each profile has its own default wallet', () => {
    const ws = [W('c1', { is_default: 1 }), W('c2', { profile_id: 'p2', is_default: 1 })];
    const b = computeBalances({ wallets: ws, transactions: [
      { type: 'expense', amount_minor: 100, profile_id: 'p2' },
      { type: 'income', amount_minor: 500, profile_id: 'p1' },
    ] });
    expect(b).toEqual({ c1: 500, c2: -100 });
  });

  test('adjust balance: new opening makes the balance equal the target', () => {
    const transactions = [tx({ type: 'expense', amount_minor: 3000 })];
    const cur = computeBalances({ wallets, transactions }).cash; // 7000
    const opening = openingForTarget(wallets[0], cur, 12345);
    const after = computeBalances({ wallets: [{ ...wallets[0], opening_balance_minor: opening }, wallets[1]], transactions });
    expect(after.cash).toBe(12345);
  });
});
