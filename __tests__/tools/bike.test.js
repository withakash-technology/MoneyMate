import { computeMileage, currentOdometer, latestServices, odometerProblem, serviceStatus } from '../../lib/tools/bike';
import plan from '../../lib/tools/planners/bike';

const fill = (id, date, odometer_km, litres, extra = {}) => ({
  id, kind: 'bike_fuel', title: 'Fuel fill',
  data: { date, odometer_km, litres_centi: litres * 100, amount_minor: litres * 12500, full: true, ...extra },
});
const service = (id, title, date, data = {}) => ({ id, kind: 'bike_service', title, data: { date, ...data } });

describe('mileage', () => {
  test('full to full', () => {
    const m = computeMileage([fill('b', '2026-01-10', 1400, 10), fill('a', '2026-01-01', 1000, 8)]);
    expect(m.byId).toEqual({ b: 40 });
    expect(m.average).toBe(40);
    expect(m.last).toBe(40);
    expect(m.costPerKmMinor).toBe(313); // 1250.00 over 400 km
  });

  test('partial fills add their litres to the next full one', () => {
    const m = computeMileage([
      fill('a', '2026-01-01', 1000, 8),
      fill('p', '2026-01-05', 1150, 4, { full: false }),
      fill('b', '2026-01-10', 1400, 6),
    ]);
    expect(m.byId).toEqual({ b: 40 });
  });

  test('average is total distance over total litres', () => {
    const m = computeMileage([
      fill('a', '2026-01-01', 1000, 5),
      fill('b', '2026-01-05', 1100, 2), // 50 km/L
      fill('c', '2026-01-20', 1400, 10), // 30 km/L
    ]);
    expect(m.average).toBeCloseTo(400 / 12);
    expect(m.last).toBe(30);
  });

  test('a missed fill breaks the chain', () => {
    const m = computeMileage([
      fill('a', '2026-01-01', 1000, 8),
      fill('b', '2026-02-01', 2000, 10, { missed: true }),
      fill('c', '2026-02-10', 2400, 10),
    ]);
    expect(m.byId).toEqual({ c: 40 });
  });

  test('nothing to show without two full fills', () => {
    expect(computeMileage([]).average).toBeNull();
    expect(computeMileage([fill('a', '2026-01-01', 1000, 8), fill('b', '2026-01-02', 1100, 2, { full: false })]).average).toBeNull();
    // Topping up again at the same odometer is not a distance.
    expect(computeMileage([fill('a', '2026-01-01', 1000, 8), fill('b', '2026-01-01', 1000, 1)]).byId).toEqual({});
  });
});

describe('odometer', () => {
  const items = [fill('a', '2026-01-01', 1000, 8), service('s', 'Engine oil', '2026-03-01', { odometer_km: 2000 })];

  test('rejects a reading out of step with the dates', () => {
    expect(odometerProblem(items, { date: '2026-02-01', odometer_km: 900 })).toMatch('1000 km');
    expect(odometerProblem(items, { date: '2026-02-01', odometer_km: 2500 })).toMatch('2000 km');
    expect(odometerProblem(items, { date: '2026-02-01', odometer_km: 1500 })).toBeNull();
    expect(odometerProblem(items, { id: 'a', date: '2026-01-01', odometer_km: 1200 })).toBeNull();
    expect(currentOdometer(items)).toBe(2000);
  });
});

describe('service due', () => {
  const old = service('o', 'Engine oil', '2026-01-01', { next_date: '2026-12-28', next_km: 1500 });
  const fresh = service('n', 'engine oil ', '2026-11-01', { next_date: '2026-12-30', next_km: 3000 });
  const now = new Date(2026, 11, 22, 8);
  const windowEnd = new Date(2027, 0, 21);

  test('only the latest of each type is live', () => {
    expect(latestServices([old, fresh]).map((s) => s.id)).toEqual(['n']);
  });

  test('status by date or km', () => {
    expect(serviceStatus(fresh, 2600, now)).toEqual({ daysLeft: 8, kmLeft: 400, due: false });
    expect(serviceStatus(fresh, 3010, now).due).toBe(true);
    expect(serviceStatus(service('x', 'Brake', '2026-01-01'), 100, now)).toEqual({ daysLeft: null, kmLeft: null, due: false });
  });

  test('reminds three days before and on the day, at 9:00', () => {
    const out = plan({ items: [old, fresh], now, windowEnd });
    expect(out.map((r) => r.date)).toEqual([new Date(2026, 11, 27, 9), new Date(2026, 11, 30, 9)]);
    expect(out.map((r) => r.id)).toEqual(['bike-n-2026-12-30-soon', 'bike-n-2026-12-30-due']);
    expect(plan({ items: [fill('a', '2026-01-01', 1, 1)], now, windowEnd })).toEqual([]);
  });
});
