import { STATIONS, FARES, getFare } from '../../lib/tools/metro-fare';

describe('MRT Line 6 fares', () => {
  test('16 open stations, Uttara North to Motijheel, no Kamalapur', () => {
    expect(STATIONS).toHaveLength(16);
    expect(STATIONS[0].name).toBe('Uttara North');
    expect(STATIONS[15].name).toBe('Motijheel');
    expect(STATIONS.map((s) => s.name)).not.toContain('Kamalapur');
    expect(new Set(STATIONS.map((s) => s.id)).size).toBe(16);
  });

  test('the table is square, symmetric and within 20 to 100 taka', () => {
    expect(FARES).toHaveLength(16);
    FARES.forEach((row, i) => {
      expect(row).toHaveLength(16);
      row.forEach((fare, j) => {
        expect(fare).toBe(FARES[j][i]);
        if (i === j) expect(fare).toBe(0);
        else expect([20, 30, 40, 50, 60, 70, 80, 90, 100]).toContain(fare);
      });
    });
  });

  test('a longer ride from the same station is never cheaper', () => {
    FARES.forEach((row, i) => {
      for (let j = i + 2; j < 16; j += 1) expect(row[j]).toBeGreaterThanOrEqual(row[j - 1]);
      for (let j = i - 2; j >= 0; j -= 1) expect(row[j]).toBeGreaterThanOrEqual(row[j + 1]);
    });
  });

  test.each([
    ['uttara-north', 'motijheel', 100],
    ['uttara-center', 'motijheel', 90],
    ['uttara-north', 'mirpur-10', 40],
    ['uttara-north', 'agargaon', 60],
    ['uttara-north', 'farmgate', 70],
    ['mirpur-10', 'motijheel', 60],
    ['agargaon', 'motijheel', 50],
    ['farmgate', 'motijheel', 30],
    ['shahbag', 'motijheel', 20],
  ])('%s to %s is %i, both directions', (a, b, fare) => {
    expect(getFare(a, b).fare).toBe(fare);
    expect(getFare(b, a).fare).toBe(fare);
  });

  test('pass fare is 10% less', () => {
    expect(getFare('uttara-north', 'motijheel')).toMatchObject({ passFare: 90, highFare: null, stops: 15 });
    expect(getFare('uttara-north', 'uttara-center').passFare).toBe(18);
  });

  test('the disputed Mirpur 11 and Shahbag pair shows both values', () => {
    for (const [a, b] of [['mirpur-11', 'shahbag'], ['shahbag', 'mirpur-11']]) {
      expect(getFare(a, b)).toMatchObject({ fare: 50, passFare: 45, highFare: 60, highPassFare: 54 });
    }
    expect(getFare('mirpur-11', 'dhaka-university').highFare).toBeNull();
  });

  test('same or unknown station has no fare', () => {
    expect(getFare('farmgate', 'farmgate')).toBeNull();
    expect(getFare('farmgate', 'kamalapur')).toBeNull();
  });
});
