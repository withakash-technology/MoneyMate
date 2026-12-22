// Pure jakat maths. Money is in minor units (paisa); gold and silver weights
// are numbers in bhori or grams.
import { parseAmountInput } from '../money';
import { parseNumber } from './calculators';

export const BHORI_GRAMS = 11.664;
// 7.5 bhori of gold, 52.5 bhori of silver.
export const NISAB_GRAMS = { gold: 87.48, silver: 612.36 };

export const DEFAULT_FORM = {
  weightUnit: 'bhori', priceUnit: 'bhori', basis: 'silver',
  gold: '', goldPrice: '', silver: '', silverPrice: '',
  cash: '', bank: '', mobile: '', investments: '', receivable: '', debts: '',
};

const MONEY_FIELDS = ['cash', 'bank', 'mobile', 'investments', 'receivable', 'debts'];
const LABELS = {
  gold: 'gold weight', silver: 'silver weight', goldPrice: 'gold price', silverPrice: 'silver price',
  cash: 'cash', bank: 'bank money', mobile: 'mobile wallet money', investments: 'investments',
  receivable: 'money owed to you', debts: 'debts you owe',
};

// Saved data -> form: unknown keys and non-text values are dropped.
export const toForm = (data) => {
  const form = { ...DEFAULT_FORM };
  for (const key of Object.keys(DEFAULT_FORM)) {
    if (typeof data?.[key] === 'string') form[key] = data[key];
  }
  return form;
};

const blank = (v) => String(v ?? '').trim() === '';
const gramsPer = (unit) => (unit === 'gram' ? 1 : BHORI_GRAMS);

// Value of `grams` of metal when the price is per bhori or per gram.
const valueOf = (grams, priceMinor, priceUnit) => Math.round((grams / gramsPer(priceUnit)) * priceMinor);

// Returns { error } (a sentence for the user) or the full working. Blank
// fields count as zero, but a weight without a price is an error so that gold
// or silver is never silently left out.
export const calculateJakat = (input) => {
  const form = toForm(input);
  const money = {};
  for (const key of [...MONEY_FIELDS, 'goldPrice', 'silverPrice']) {
    const minor = blank(form[key]) ? 0 : parseAmountInput(form[key]);
    if (minor == null) return { error: `Check the amount for ${LABELS[key]}` };
    money[key] = minor;
  }

  const grams = {};
  for (const metal of ['gold', 'silver']) {
    const weight = blank(form[metal]) ? 0 : parseNumber(form[metal]);
    if (weight == null || weight < 0) return { error: `Check the ${LABELS[metal]}` };
    grams[metal] = weight * gramsPer(form.weightUnit);
    if (weight > 0 && !money[`${metal}Price`]) return { error: `Enter today's ${metal} price` };
  }

  const basis = form.basis === 'gold' ? 'gold' : 'silver';
  if (!money[`${basis}Price`]) return { error: `Enter today's ${basis} price to work out the nisab` };

  const gold = valueOf(grams.gold, money.goldPrice, form.priceUnit);
  const silver = valueOf(grams.silver, money.silverPrice, form.priceUnit);
  const assets = gold + silver + money.cash + money.bank + money.mobile + money.investments + money.receivable;
  const net = assets - money.debts;
  const nisab = valueOf(NISAB_GRAMS[basis], money[`${basis}Price`], form.priceUnit);
  if (![assets, net, nisab].every(Number.isSafeInteger)) return { error: 'These amounts are too large' };

  const reached = net >= nisab;
  return {
    error: null,
    basis,
    lines: {
      gold, silver, cash: money.cash, bank: money.bank, mobile: money.mobile,
      investments: money.investments, receivable: money.receivable,
    },
    assets,
    debts: money.debts,
    net,
    nisab,
    reached,
    jakat: reached ? Math.round(net / 40) : 0, // 2.5 percent
  };
};

const truthy = (v) => v === true || v === 1;
const GROUP_OF = { bank: 'bank', card: 'bank', bkash: 'mobile', nagad: 'mobile', rocket: 'mobile' };

// Splits wallet balances into the cash / bank / mobile fields. Wallets below
// zero and wallets in another currency are not counted, only reported.
export const walletTotals = (wallets = [], balances = {}, currency = 'BDT') => {
  const totals = { cash: 0, bank: 0, mobile: 0 };
  const counted = [];
  const skipped = [];
  for (const w of wallets) {
    if (truthy(w.is_archived)) continue;
    const minor = balances[w.id] || 0;
    if (!minor) continue;
    if (w.currency && w.currency !== currency) skipped.push({ name: w.name, reason: `in ${w.currency}` });
    else if (minor < 0) skipped.push({ name: w.name, reason: 'below zero' });
    else {
      totals[GROUP_OF[w.kind] || 'cash'] += minor;
      counted.push(w.name);
    }
  }
  return { ...totals, counted, skipped };
};
