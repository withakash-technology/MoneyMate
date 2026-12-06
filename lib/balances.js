// Wallet balances. Pure, integer minor units only (no floats, no I/O).
//
//   balance = opening + income - expense - transfers out + transfers in
//             + debt effects (lent -amt, borrowed +amt, got_back +amt, paid_back -amt)
//
// Transactions / debts with no wallet_id count toward the default wallet of
// their profile. Archived wallets keep their balance (history stays correct);
// the UI just hides them and `totalBalance` leaves them out.

export const DEBT_SIGN = { lent: -1, borrowed: 1, got_back: 1, paid_back: -1 };

const truthy = (v) => v === true || v === 1;

// Which wallet a row without an explicit wallet belongs to.
const makeDefaultResolver = (wallets) => {
  const byProfile = new Map();
  let fallback = null;
  for (const w of wallets) {
    if (!truthy(w.is_default)) continue;
    if (w.profile_id) byProfile.set(w.profile_id, w.id);
    if (!fallback) fallback = w.id;
  }
  return (profileId) => (profileId && byProfile.get(profileId)) || (byProfile.size <= 1 ? fallback : null);
};

export const computeBalances = ({ wallets = [], transactions = [], debts = [] }) => {
  const balances = {};
  for (const w of wallets) balances[w.id] = Number(w.opening_balance_minor) || 0;
  const defaultFor = makeDefaultResolver(wallets);
  const add = (walletId, delta) => {
    if (walletId != null && walletId in balances) balances[walletId] += delta;
  };

  for (const t of transactions) {
    const amt = Number(t.amount_minor) || 0;
    const from = t.wallet_id || defaultFor(t.profile_id);
    if (t.type === 'income') add(from, amt);
    else if (t.type === 'expense') add(from, -amt);
    else if (t.type === 'transfer') {
      add(from, -amt);
      add(t.to_wallet_id || null, amt);
    }
  }
  for (const d of debts) {
    const sign = DEBT_SIGN[d.kind];
    if (!sign || !d.wallet_id) continue; // a debt with no wallet does not move wallet money
    add(d.wallet_id, sign * (Number(d.amount_minor) || 0));
  }
  return balances;
};

// Sum of the balances of non-archived wallets.
export const totalBalance = (wallets, balances) =>
  wallets.reduce((s, w) => (truthy(w.is_archived) ? s : s + (balances[w.id] || 0)), 0);

// New opening balance that makes a wallet's balance equal `targetMinor`.
export const openingForTarget = (wallet, currentBalanceMinor, targetMinor) =>
  (Number(wallet.opening_balance_minor) || 0) + (Number(targetMinor) - Number(currentBalanceMinor));
