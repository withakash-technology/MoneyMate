// Dhaka MRT Pass / Rapid Pass reader logic: a FeliCa (NFC-F) card with a
// history of 20 records of 16 bytes each, newest first. Pure, no native code.
// The card format (service code, record layout, station codes) was learned from
// the MRT Buddy project, github.com/aniruddha-adhikary/mrt-buddy. The code here
// is our own. Everything is read-only: only "Read Without Encryption" is sent.

const HISTORY_SERVICE = 0x220f;
const READ_COMMAND = 0x06;
const READ_RESPONSE = 0x07;
export const HISTORY_LENGTH = 20;
const PER_READ = 10;
const RECORD_BYTES = 16;
// Far above what these cards can hold; anything bigger means we misread.
const MAX_BALANCE_TAKA = 100000;

const METRO_STATIONS = {
  10: 'Motijheel',
  20: 'Bangladesh Secretariat',
  25: 'Dhaka University',
  30: 'Shahbagh',
  35: 'Karwan Bazar',
  40: 'Farmgate',
  45: 'Bijoy Sarani',
  50: 'Agargaon',
  55: 'Shewrapara',
  60: 'Kazipara',
  65: 'Mirpur 10',
  70: 'Mirpur 11',
  75: 'Pallabi',
  80: 'Uttara South',
  85: 'Uttara Center',
  90: 'Uttara North',
};

const BUS_STATIONS = {
  13: 'Mohanagar',
  16: 'Rampura',
  17: 'Badda',
  19: 'Police Plaza',
  28: 'FDC',
};

// The first four bytes of a record say what it is.
const KINDS = {
  '08521000': 'metro',
  '08d22000': 'bus_board',
  '42d63000': 'bus_ride',
  '1d600201': 'topup',
  '42600200': 'topup',
};

const CARD_MESSAGES = {
  lost: 'The card moved away. Hold it still against the back of your phone and try again.',
  unknown: 'This does not look like an MRT Pass or Rapid Pass.',
  empty: 'This card has no records yet.',
  cancelled: 'Scan cancelled.',
  unavailable: 'Card reading needs the installed MoneyMate app. It does not work in Expo Go.',
};

export class CardError extends Error {
  constructor(code) {
    super(CARD_MESSAGES[code] || 'Could not read the card. Try again.');
    this.name = 'CardError';
    this.code = code;
  }
}

export const hexToBytes = (hex) => {
  if (typeof hex !== 'string' || hex.length % 2 || !/^[0-9a-f]*$/i.test(hex)) return [];
  return Array.from({ length: hex.length / 2 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
};

export const buildReadCommand = (idm, first, count) => {
  const command = [0, READ_COMMAND, ...idm, 1, HISTORY_SERVICE & 0xff, HISTORY_SERVICE >> 8, count];
  for (let i = 0; i < count; i += 1) command.push(0x80, first + i);
  command[0] = command.length;
  return command;
};

// Response: length, 0x07, card id (8), two status bytes, record count, records.
// Returns the records, or null when the card refused or the frame is not whole.
export const parseReadResponse = (response, idm, count) => {
  const bytes = Array.from(response || [], (b) => b & 0xff);
  if (bytes.length < 13 || bytes[1] !== READ_RESPONSE) return null;
  if (idm.some((b, i) => bytes[2 + i] !== b)) return null;
  if (bytes[10] !== 0 || bytes[11] !== 0) return null;
  const found = bytes[12];
  if (found < 1 || found > count || bytes.length < 13 + found * RECORD_BYTES) return null;
  return Array.from({ length: found }, (_, i) => bytes.slice(13 + i * RECORD_BYTES, 13 + (i + 1) * RECORD_BYTES));
};

const isBlank = (record) => record.every((b) => b === 0);
const pad = (n) => String(n).padStart(2, '0');

// Bytes 4-6, high to low: year from 2000 (7 bits), month (4), day (5), hour (5),
// and 3 bits we do not use. The card keeps Dhaka time to the hour only.
const decodeTime = (record, now) => {
  const value = (record[4] << 16) | (record[5] << 8) | record[6];
  const year = 2000 + (value >> 17);
  const month = (value >> 13) & 0x0f;
  const day = (value >> 8) & 0x1f;
  const hour = (value >> 3) & 0x1f;
  if (year < 2020 || year > now.getFullYear() + 1 || month < 1 || month > 12 || hour > 23) return null;
  if (day < 1 || day > new Date(year, month, 0).getDate()) return null;
  return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:00:00`;
};

// One record, or null when it cannot be decoded with confidence.
export const decodeRecord = (record, now = new Date()) => {
  if (!record || record.length !== RECORD_BYTES || isBlank(record)) return null;
  const at = decodeTime(record, now);
  const balance = record[11] | (record[12] << 8) | (record[13] << 16);
  if (!at || balance > MAX_BALANCE_TAKA) return null;
  const header = record.slice(0, 4).map((b) => b.toString(16).padStart(2, '0')).join('');
  const kind = KINDS[header] || 'other';
  return { kind, at, from_code: record[8], to_code: record[10], balance_minor: balance * 100 };
};

// The fare is the drop from the record before it. It is only claimed when both
// records sit next to each other and the direction makes sense.
const changeBetween = (record, older) => {
  if (!older || older.at > record.at) return null;
  const change = record.balance_minor - older.balance_minor;
  if (record.kind === 'metro' && change > 0) return null;
  if (record.kind === 'topup' && change < 0) return null;
  return change;
};

// `records`: HISTORY_LENGTH entries, 16 bytes each or null when not read.
export const summarizeHistory = (records, now = new Date()) => {
  const decoded = records.map((r) => decodeRecord(r, now));
  const trips = [];
  let unreadable = 0;
  decoded.forEach((entry, i) => {
    if (entry) trips.push({ ...entry, amount_minor: changeBetween(entry, decoded[i + 1]) });
    else if (!records[i] || !isBlank(records[i])) unreadable += 1;
  });
  return {
    // Only the newest record holds the current balance.
    balance_minor: decoded[0] ? decoded[0].balance_minor : null,
    trips,
    partial: unreadable > 0,
  };
};

// `transceive(bytes) => Promise<bytes>` talks to the connected card.
export const readHistory = async (transceive, idm, now = new Date()) => {
  if (!idm || idm.length !== 8) throw new CardError('unknown');
  const records = Array(HISTORY_LENGTH).fill(null);
  for (let first = 0; first < HISTORY_LENGTH; first += PER_READ) {
    let response;
    try {
      response = await transceive(buildReadCommand(idm, first, PER_READ));
    } catch (e) {
      if (first === 0) throw new CardError('lost');
      break; // keep what we already have
    }
    const found = parseReadResponse(response, idm, PER_READ);
    if (!found) {
      if (first === 0) throw new CardError('unknown');
      break;
    }
    found.forEach((record, i) => { records[first + i] = record; });
  }
  const summary = summarizeHistory(records, now);
  if (!summary.trips.length) {
    throw new CardError(records.every((r) => r && isBlank(r)) ? 'empty' : 'unknown');
  }
  return summary;
};

export const tripTitle = ({ kind, from_code: from, to_code: to }) => {
  const name = (table, code) => table[code] || `Unknown station (${code})`;
  if (kind === 'metro') return `${name(METRO_STATIONS, from)} to ${name(METRO_STATIONS, to)}`;
  if (kind === 'bus_board') return `Bus boarding at ${name(BUS_STATIONS, from)}`;
  if (kind === 'bus_ride') return `Bus, ${name(BUS_STATIONS, from)} to ${name(BUS_STATIONS, to)}`;
  if (kind === 'topup') return 'Top up';
  return 'Other card entry';
};

// What gets saved as the `metro_scan` item. The card's id is never included.
export const toScanData = (summary, now = new Date()) => ({
  balance_minor: summary.balance_minor,
  trips: summary.trips,
  partial: summary.partial,
  read_at: now.toISOString(),
});
