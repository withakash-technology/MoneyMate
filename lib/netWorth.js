import { totalBalance } from './balances';

// Net worth = what the wallets hold + what people owe you - what you owe them.
// A debt that moved money through a wallet already changed that wallet's
// balance (lent takes cash out, but the person now owes you the same amount),
// so the two sides cancel and nothing is counted twice.
export const computeNetWorth = ({ wallets = [], balances = {}, pabo = 0, dibo = 0 } = {}) => {
  const assets = totalBalance(wallets, balances);
  return {
    assets,
    owedToYou: pabo,
    owedByYou: dibo,
    total: assets + pabo - dibo,
  };
};
