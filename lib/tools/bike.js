import { dayDiff, parseDay } from './countdown';

export const FUEL_KIND = 'bike_fuel';
export const SERVICE_KIND = 'bike_service';
export const SERVICE_TYPES = ['Engine oil', 'Full service', 'Brake', 'Tyre', 'Chain', 'Battery'];

// Litres are stored in hundredths (integer), money in minor units, odometer
// readings in km.
const odo = (item) => Number(item.data?.odometer_km) || 0;
const day = (item) => String(item.data?.date || '');

export const sortFills = (items = []) =>
  items.filter((i) => i.kind === FUEL_KIND).sort((a, b) => odo(a) - odo(b) || day(a).localeCompare(day(b)));

// Full tank to full tank: the fuel used over a distance is everything put in
// after one full fill up to and including the next full one. Partial fills
// add to the litres; a skipped fill breaks the chain.
export const computeMileage = (items = []) => {
  const byId = {};
  let anchor = null;
  let centi = 0;
  let cost = 0;
  let totalKm = 0;
  let totalCenti = 0;
  let totalCost = 0;
  let last = null;
  for (const fill of sortFills(items)) {
    const d = fill.data || {};
    if (d.missed) { anchor = null; centi = 0; cost = 0; }
    if (anchor) {
      centi += Number(d.litres_centi) || 0;
      cost += Number(d.amount_minor) || 0;
    }
    if (!d.full) continue;
    if (anchor) {
      const km = odo(fill) - odo(anchor);
      if (km > 0 && centi > 0) {
        last = (km * 100) / centi;
        byId[fill.id] = last;
        totalKm += km;
        totalCenti += centi;
        totalCost += cost;
      }
    }
    anchor = fill;
    centi = 0;
    cost = 0;
  }
  return {
    byId,
    last,
    average: totalCenti ? (totalKm * 100) / totalCenti : null,
    costPerKmMinor: totalKm ? Math.round(totalCost / totalKm) : null,
  };
};

// A reading that does not fit between the earlier and later dated records is
// almost always a typo. Returns a message, or null when it is fine.
export const odometerProblem = (items = [], { id, date, odometer_km: reading }) => {
  for (const item of items) {
    if (item.id === id || (item.kind !== FUEL_KIND && item.kind !== SERVICE_KIND)) continue;
    const other = odo(item);
    if (!other || !day(item)) continue;
    if (day(item) < date && other > reading) return `Odometer was already ${other} km on ${day(item)}. Check the reading.`;
    if (day(item) > date && other < reading) return `Odometer was only ${other} km later, on ${day(item)}. Check the reading.`;
  }
  return null;
};

export const currentOdometer = (items = []) =>
  items.reduce((max, i) => (i.kind === FUEL_KIND || i.kind === SERVICE_KIND ? Math.max(max, odo(i)) : max), 0);

export const sortServices = (items = []) =>
  items.filter((i) => i.kind === SERVICE_KIND).sort((a, b) => day(b).localeCompare(day(a)) || odo(b) - odo(a));

// The newest record of each service type. Only these still have a live "next
// due": doing the job again replaces the old one.
export const latestServices = (items = []) => {
  const seen = new Set();
  return sortServices(items).filter((s) => {
    const key = String(s.title || '').trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const serviceStatus = (service, odometerNow, now = new Date()) => {
  const next = parseDay(service.data?.next_date);
  const nextKm = Number(service.data?.next_km) || null;
  const daysLeft = next ? dayDiff(now, next) : null;
  const kmLeft = nextKm && odometerNow ? Math.round((nextKm - odometerNow) * 10) / 10 : null;
  const due = (daysLeft !== null && daysLeft <= 0) || (kmLeft !== null && kmLeft <= 0);
  return { daysLeft, kmLeft, due };
};

const litresText = (centi) => String(Math.round(Number(centi) || 0) / 100);

export const litresLabel = (centi) => `${litresText(centi)} L`;
