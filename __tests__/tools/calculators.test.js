import {
  parseNumber, parsePercent, calculateEmi, calculateDiscount, convert, formatNumber, UNITS, MAX_MONTHS,
} from '../../lib/tools/calculators';

describe('input parsing', () => {
  test('numbers', () => {
    expect(parseNumber('1,234.5')).toBe(1234.5);
    expect(parseNumber('-40')).toBe(-40);
    expect(parseNumber('.5')).toBe(0.5);
    for (const bad of ['', '-', '.', 'abc', '1e3', '1.2.3', null]) expect(parseNumber(bad)).toBeNull();
  });
  test('percent: blank is zero, over 100 and junk are rejected', () => {
    expect(parsePercent('')).toBe('0');
    expect(parsePercent('7.5')).toBe('7.5');
    expect(parsePercent('100')).toBe('100');
    for (const bad of ['101', '-5', 'x', '1.234']) expect(parsePercent(bad)).toBeNull();
  });
});

describe('EMI', () => {
  test('1,00,000 at 12% for 12 months', () => {
    const r = calculateEmi({ principalMinor: 10000000, annualRate: 12, months: 12 });
    expect(r.monthlyMinor).toBe(888488); // 8,884.88
    expect(r.totalMinor).toBe(10661856);
    expect(r.interestMinor).toBe(661856);
  });
  test('5,00,000 at 9% for 60 months', () => {
    const r = calculateEmi({ principalMinor: 50000000, annualRate: 9, months: 60 });
    expect(r.monthlyMinor).toBe(1037918); // 10,379.18
    expect(r.interestMinor).toBe(1037918 * 60 - 50000000);
  });
  test('zero percent has no interest, even when it does not divide evenly', () => {
    expect(calculateEmi({ principalMinor: 1000000, annualRate: 0, months: 3 }))
      .toEqual({ monthlyMinor: 333333, totalMinor: 1000000, interestMinor: 0 });
  });
  test('one month is principal plus one month of interest', () => {
    expect(calculateEmi({ principalMinor: 100000, annualRate: 12, months: 1 }).monthlyMinor).toBe(101000);
  });
  test('interest is never negative at tiny rates', () => {
    expect(calculateEmi({ principalMinor: 100, annualRate: 0.01, months: 360 }).interestMinor).toBeGreaterThanOrEqual(0);
  });
  test.each([
    [{ principalMinor: null, annualRate: 9, months: 12 }],
    [{ principalMinor: 0, annualRate: 9, months: 12 }],
    [{ principalMinor: 100, annualRate: null, months: 12 }],
    [{ principalMinor: 100, annualRate: -1, months: 12 }],
    [{ principalMinor: 100, annualRate: 101, months: 12 }],
    [{ principalMinor: 100, annualRate: 9, months: 0 }],
    [{ principalMinor: 100, annualRate: 9, months: 1.5 }],
    [{ principalMinor: 100, annualRate: 9, months: MAX_MONTHS + 1 }],
  ])('rejects %p', (input) => expect(calculateEmi(input)).toBeNull());
});

describe('discount', () => {
  test('two discounts then VAT: 1000, 20%, 10%, VAT 15%', () => {
    expect(calculateDiscount({ priceMinor: 100000, percent: '20', secondPercent: '10', vatPercent: '15' })).toEqual({
      firstMinor: 20000, secondMinor: 8000, savedMinor: 28000, discountedMinor: 72000, vatMinor: 10800, payMinor: 82800,
    });
  });
  test('a single discount', () => {
    expect(calculateDiscount({ priceMinor: 99900, percent: '12.5' }).payMinor).toBe(87412); // 999 - 124.88
  });
  test('100 percent off', () => {
    expect(calculateDiscount({ priceMinor: 5000, percent: '100', vatPercent: '15' }).payMinor).toBe(0);
  });
});

describe('unit conversion', () => {
  test.each([
    ['length', 1, 'mi', 'km', 1.609344],
    ['length', 1, 'ft', 'in', 12],
    ['length', 1, 'yd', 'ft', 3],
    ['length', 250, 'cm', 'm', 2.5],
    ['length', 1, 'in', 'mm', 25.4],
    ['weight', 1, 'kg', 'lb', 2.2046226218],
    ['weight', 1, 'lb', 'oz', 16],
    ['weight', 1, 'bhori', 'g', 11.664],
    ['weight', 1.5, 'tonne', 'kg', 1500],
    ['temperature', 100, 'c', 'f', 212],
    ['temperature', -40, 'f', 'c', -40],
    ['temperature', 0, 'c', 'k', 273.15],
    ['temperature', 98.6, 'f', 'c', 37],
    ['land', 1, 'acre', 'shotok', 100],
    ['land', 1, 'shotok', 'sqft', 435.6],
    ['land', 1, 'katha', 'sqft', 720],
    ['land', 1, 'bigha', 'katha', 20],
    ['land', 1, 'bigha', 'sqft', 14400],
    ['land', 1, 'bigha', 'shotok', 33.0578512397],
    ['land', 5, 'katha', 'shotok', 8.2644628099],
  ])('%s: %p %s -> %s', (category, value, from, to, expected) => {
    expect(convert(category, value, from, to)).toBeCloseTo(expected, 8);
  });

  test('every pair round trips', () => {
    for (const [category, units] of Object.entries(UNITS)) {
      for (const a of units) {
        for (const b of units) {
          expect(convert(category, convert(category, 7, a.id, b.id), b.id, a.id)).toBeCloseTo(7, 6);
        }
      }
    }
  });

  test('formatNumber', () => {
    expect(formatNumber(1500)).toBe('1,500');
    expect(formatNumber(33.0578512397)).toBe('33.0579');
    expect(formatNumber(1.609344)).toBe('1.60934');
    expect(formatNumber(0.000001)).toBe('0.000001');
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(-40)).toBe('-40');
    expect(formatNumber(1234567.891)).toBe('1,234,567.891');
  });
});
