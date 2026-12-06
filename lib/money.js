// Money as integers. Every amount in the app is held as "minor units"
// (paisa/cents) so sums are exact; floats only appear at the display edge.
// The scale is fixed at 100 until per-currency exponents arrive (P7).
export const SCALE = 100;

// Typed text -> minor units. Accepts "1,234.5", "1234", ".5". Returns null
// for anything that is not a plain non-negative amount with at most two
// decimals (the caller shows "Enter a valid amount"). No float math.
export const parseAmountInput = (text) => {
  if (text == null) return null;
  const s = String(text).replace(/[,\s]/g, '');
  if (!/^\d*\.?\d*$/.test(s) || s === '' || s === '.') return null;
  const [whole = '', frac = ''] = s.split('.');
  if (frac.length > 2) return null;
  const minor = Number(whole || '0') * SCALE + Number(frac.padEnd(2, '0') || '0');
  return Number.isSafeInteger(minor) ? minor : null;
};

// Cloud numeric (JSON number or string) -> minor units. Exact for values
// with at most two decimals, which the numeric(14,2) columns guarantee.
export const fromServer = (value) => {
  if (value == null || value === '') return 0;
  return Math.round(Number(value) * SCALE);
};

// Minor units -> decimal string the cloud accepts ("12.50"). Exact.
export const toServer = (minor) => {
  const m = Math.round(Number(minor) || 0);
  const sign = m < 0 ? '-' : '';
  const abs = Math.abs(m);
  return `${sign}${Math.floor(abs / SCALE)}.${String(abs % SCALE).padStart(2, '0')}`;
};

// For the display layer and legacy number-based formatters only.
export const toDisplayNumber = (minor) => (Number(minor) || 0) / SCALE;

// Editing: minor units -> text for an input box ("12.5" not "12.50").
export const toInputText = (minor) => {
  const s = toServer(minor);
  return s.replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
};

// Percentage of an amount (e.g. a 1.85% cash-out charge), rounded to the
// nearest minor unit. The percentage is parsed to basis points first so it
// never goes through a float multiplication of the money itself.
export const percentOf = (minor, percentText) => {
  const bps = parseAmountInput(percentText);
  if (bps == null) return 0;
  return Math.round((Number(minor) * bps) / (SCALE * 100));
};
