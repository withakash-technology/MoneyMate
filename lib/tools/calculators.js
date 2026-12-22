// Pure maths for the Calculators tool. Money is in minor units (paisa).
import { parseAmountInput, percentOf } from '../money';

// A plain number for measurements (not money): "1,234.5", ".5", "-40".
export const parseNumber = (text) => {
  const s = String(text ?? '').replace(/[,\s]/g, '');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

// Percent text -> the same text if it is 0 to 100 with at most two decimals.
// Blank means 0. Anything else is null.
export const parsePercent = (text) => {
  const s = String(text ?? '').trim();
  if (!s) return '0';
  const bps = parseAmountInput(s);
  return bps == null || bps > 10000 ? null : s;
};

export const MAX_MONTHS = 600;

// Reducing-balance EMI. Returns null when the inputs make no sense.
export const calculateEmi = ({ principalMinor, annualRate, months }) => {
  if (!Number.isFinite(principalMinor) || principalMinor <= 0) return null;
  if (!Number.isFinite(annualRate) || annualRate < 0 || annualRate > 100) return null;
  if (!Number.isInteger(months) || months < 1 || months > MAX_MONTHS) return null;

  if (annualRate === 0) {
    return { monthlyMinor: Math.round(principalMinor / months), totalMinor: principalMinor, interestMinor: 0 };
  }
  const r = annualRate / 1200;
  const monthlyMinor = Math.round((principalMinor * r) / -Math.expm1(-months * Math.log1p(r)));
  const totalMinor = Math.max(monthlyMinor * months, principalMinor);
  return { monthlyMinor, totalMinor, interestMinor: totalMinor - principalMinor };
};

// Price, then first discount, then second discount, then VAT on what is left.
// Percentages are text (see parsePercent).
export const calculateDiscount = ({ priceMinor, percent, secondPercent = '0', vatPercent = '0' }) => {
  const firstMinor = percentOf(priceMinor, percent);
  const secondMinor = percentOf(priceMinor - firstMinor, secondPercent);
  const discountedMinor = priceMinor - firstMinor - secondMinor;
  const vatMinor = percentOf(discountedMinor, vatPercent);
  return {
    firstMinor,
    secondMinor,
    savedMinor: firstMinor + secondMinor,
    discountedMinor,
    vatMinor,
    payMinor: discountedMinor + vatMinor,
  };
};

// Each unit's size in the category's base unit (metre, gram, square foot).
export const UNITS = {
  length: [
    { id: 'mm', label: 'Millimetre', size: 0.001 },
    { id: 'cm', label: 'Centimetre', size: 0.01 },
    { id: 'm', label: 'Metre', size: 1 },
    { id: 'km', label: 'Kilometre', size: 1000 },
    { id: 'in', label: 'Inch', size: 0.0254 },
    { id: 'ft', label: 'Foot', size: 0.3048 },
    { id: 'yd', label: 'Yard', size: 0.9144 },
    { id: 'mi', label: 'Mile', size: 1609.344 },
  ],
  weight: [
    { id: 'mg', label: 'Milligram', size: 0.001 },
    { id: 'g', label: 'Gram', size: 1 },
    { id: 'kg', label: 'Kilogram', size: 1000 },
    { id: 'tonne', label: 'Tonne', size: 1000000 },
    { id: 'oz', label: 'Ounce', size: 28.349523125 },
    { id: 'lb', label: 'Pound', size: 453.59237 },
    { id: 'bhori', label: 'Bhori', size: 11.664 },
  ],
  temperature: [
    { id: 'c', label: 'Celsius' },
    { id: 'f', label: 'Fahrenheit' },
    { id: 'k', label: 'Kelvin' },
  ],
  // Standard sizes: 1 acre = 100 shotok = 43,560 sq ft, 1 katha = 720 sq ft,
  // 1 bigha = 20 katha. Local katha and bigha sizes differ.
  land: [
    { id: 'shotok', label: 'Shotok (decimal)', size: 435.6 },
    { id: 'katha', label: 'Katha', size: 720 },
    { id: 'bigha', label: 'Bigha', size: 14400 },
    { id: 'acre', label: 'Acre', size: 43560 },
    { id: 'sqft', label: 'Square feet', size: 1 },
  ],
};

const toCelsius = { c: (v) => v, f: (v) => ((v - 32) * 5) / 9, k: (v) => v - 273.15 };
const fromCelsius = { c: (v) => v, f: (v) => (v * 9) / 5 + 32, k: (v) => v + 273.15 };

export const convert = (category, value, from, to) => {
  if (category === 'temperature') return fromCelsius[to](toCelsius[from](value));
  const units = UNITS[category];
  const size = (id) => units.find((u) => u.id === id).size;
  return (value * size(from)) / size(to);
};

// Readable result: about six meaningful digits, at least four decimals kept
// for small numbers, no trailing zeros, comma grouping.
export const formatNumber = (n) => {
  if (!Number.isFinite(n)) return '';
  const abs = Math.abs(n);
  // Past this a phone screen cannot show the digits anyway.
  if (abs >= 1e15) return n.toExponential(4);
  if (abs < 1e-9) return '0';
  const decimals = Math.min(12, Math.max(4, 5 - Math.floor(Math.log10(abs))));
  const [whole, frac = ''] = abs.toFixed(decimals).split('.');
  const trimmed = frac.replace(/0+$/, '');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${n < 0 ? '-' : ''}${grouped}${trimmed ? `.${trimmed}` : ''}`;
};
