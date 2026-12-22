import { parseAmountInput, toDisplayNumber, toInputText } from '../money';
import { formatAmount } from '../../utils/currency';

export const BAZAR_KIND = 'bazar_item';

// Paisa are shown only when there are some, so a total is never silently rounded.
export const formatMinor = (minor, currency) =>
  formatAmount(toDisplayNumber(minor), currency, { decimals: (Number(minor) || 0) % 100 ? 2 : 0 });

// An amount box that may be left empty. ok is false for text that is not an amount.
export const optionalAmount = (text) => {
  if (!String(text ?? '').trim()) return { ok: true, minor: null };
  const minor = parseAmountInput(text);
  return { ok: minor != null, minor };
};

// Route params for a prefilled expense on /add-transaction.
export const expenseParams = (minor, title) => ({
  type: 'expense',
  title,
  ...(minor > 0 ? { amount: toInputText(minor) } : {}),
});

// Things still to buy first; the order inside each half is kept.
export const sortBazar = (items) => [...items].sort((a, b) => Number(!!a.data.bought) - Number(!!b.data.bought));

export const boughtSummary = (items) => {
  const bought = items.filter((i) => i.data.bought);
  const priced = bought.filter((i) => i.data.price_minor > 0);
  return {
    count: bought.length,
    unpriced: bought.length - priced.length,
    total: priced.reduce((sum, i) => sum + i.data.price_minor, 0),
  };
};
