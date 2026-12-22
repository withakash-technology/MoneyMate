// Dhaka MRT Line 6 single journey fares in whole taka.
//
// Checked 22 December 2026. The official DMTCL pages could not be opened
// (certificate error), so this is the DMTCL chart (DTCA notice
// 35.02.0000.016.47.001.19-371, 8 September 2022) as republished by others.
// Two full copies agree on every pair but one:
//   https://github.com/iamgazimasud/dhaka-metro-open-data  (data/fares.csv, MetroPoth)
//   https://railmatebd.com/en/metro
// The fares to Motijheel also match DBC News' report of the DTCA chart:
//   https://dbcnews.tv/articles/120112
// MRT Pass / Rapid Pass 10% discount:
//   https://metropoth.com/blog/dhaka-metro-rail-fare-chart
//   https://en.wikipedia.org/wiki/Dhaka_Metro_Rail
//
// Kamalapur is left out: it was not open. Reports differ on when it will open:
//   https://www.tbsnews.net/bangladesh/infrastructure/metro-rails-motijheel-kamalapur-expected-open-july-next-year-1575556
//   https://www.dhakatribune.com/bangladesh/400937/metro-rail-to-open-extended-route-up-to-kamalapur

export const CHECKED_ON = '22 December 2026';
export const PASS_DISCOUNT_PERCENT = 10;

// North to south; the order matches the rows and columns of FARES.
export const STATIONS = [
  { id: 'uttara-north', name: 'Uttara North' },
  { id: 'uttara-center', name: 'Uttara Center' },
  { id: 'uttara-south', name: 'Uttara South' },
  { id: 'pallabi', name: 'Pallabi' },
  { id: 'mirpur-11', name: 'Mirpur 11' },
  { id: 'mirpur-10', name: 'Mirpur 10' },
  { id: 'kazipara', name: 'Kazipara' },
  { id: 'shewrapara', name: 'Shewrapara' },
  { id: 'agargaon', name: 'Agargaon' },
  { id: 'bijoy-sarani', name: 'Bijoy Sarani' },
  { id: 'farmgate', name: 'Farmgate' },
  { id: 'karwan-bazar', name: 'Karwan Bazar' },
  { id: 'shahbag', name: 'Shahbag' },
  { id: 'dhaka-university', name: 'Dhaka University' },
  { id: 'secretariat', name: 'Bangladesh Secretariat' },
  { id: 'motijheel', name: 'Motijheel' },
];

export const FARES = [
  [0, 20, 20, 30, 30, 40, 40, 50, 60, 60, 70, 80, 80, 90, 90, 100],
  [20, 0, 20, 20, 30, 30, 40, 40, 50, 60, 60, 70, 80, 80, 90, 90],
  [20, 20, 0, 20, 20, 30, 30, 40, 40, 50, 60, 60, 70, 70, 80, 90],
  [30, 20, 20, 0, 20, 20, 20, 30, 30, 40, 50, 50, 60, 60, 70, 80],
  [30, 30, 20, 20, 0, 20, 20, 20, 30, 40, 40, 50, 50, 60, 70, 70],
  [40, 30, 30, 20, 20, 0, 20, 20, 20, 30, 30, 40, 50, 50, 60, 60],
  [40, 40, 30, 20, 20, 20, 0, 20, 20, 20, 30, 40, 40, 50, 50, 60],
  [50, 40, 40, 30, 20, 20, 20, 0, 20, 20, 20, 30, 40, 40, 50, 50],
  [60, 50, 40, 30, 30, 20, 20, 20, 0, 20, 20, 20, 30, 30, 40, 50],
  [60, 60, 50, 40, 40, 30, 20, 20, 20, 0, 20, 20, 20, 30, 40, 40],
  [70, 60, 60, 50, 40, 30, 30, 20, 20, 20, 0, 20, 20, 20, 30, 30],
  [80, 70, 60, 50, 50, 40, 40, 30, 20, 20, 20, 0, 20, 20, 20, 30],
  [80, 80, 70, 60, 50, 50, 40, 40, 30, 20, 20, 20, 0, 20, 20, 20],
  [90, 80, 70, 60, 60, 50, 50, 40, 30, 30, 20, 20, 20, 0, 20, 20],
  [90, 90, 80, 70, 70, 60, 50, 50, 40, 40, 30, 20, 20, 20, 0, 20],
  [100, 90, 90, 80, 70, 60, 60, 50, 50, 40, 30, 30, 20, 20, 20, 0],
];

// Pairs where the sources disagree: both values are shown to the user.
// Mirpur 11 and Shahbag: one copy has 50 both ways, the other says the
// official chart prints 60 one way and 50 the other.
const UNSURE = [{ pair: ['mirpur-11', 'shahbag'], high: 60 }];

const indexOf = (id) => STATIONS.findIndex((s) => s.id === id);
const withPass = (taka) => (taka * (100 - PASS_DISCOUNT_PERCENT)) / 100;

// null for the same station or an unknown one. `highFare` is set only when
// sources disagree; `fare` is then the lower value.
export const getFare = (fromId, toId) => {
  const a = indexOf(fromId);
  const b = indexOf(toId);
  if (a < 0 || b < 0 || a === b) return null;
  const fare = FARES[a][b];
  const unsure = UNSURE.find((u) => u.pair.includes(fromId) && u.pair.includes(toId));
  return {
    fare,
    passFare: withPass(fare),
    highFare: unsure ? unsure.high : null,
    highPassFare: unsure ? withPass(unsure.high) : null,
    stops: Math.abs(a - b),
  };
};
