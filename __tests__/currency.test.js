import { formatAmount, formatSigned, getCurrencySymbol } from '../utils/currency';

describe('currency utils', () => {
  test('formatAmount groups thousands and prefixes the symbol', () => {
    expect(formatAmount(1234567, 'BDT')).toBe('৳1,234,567');
  });

  test('formatAmount keeps the sign for negatives', () => {
    expect(formatAmount(-500, 'USD')).toBe('-$500');
  });

  test('formatSigned prefixes income with + and expense with -', () => {
    expect(formatSigned(250, 'income', 'BDT')).toBe('+৳250');
    expect(formatSigned(250, 'expense', 'BDT')).toBe('-৳250');
  });

  test('formatSigned shows transfers with no sign', () => {
    expect(formatSigned(250, 'transfer', 'BDT')).toBe('৳250');
  });

  test('unknown currency code falls back to the code itself', () => {
    expect(getCurrencySymbol('XYZ')).toBe('XYZ');
  });
});
