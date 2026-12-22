import { NativeModules, Platform } from 'react-native';
import {
  CardError, HISTORY_LENGTH, buildReadCommand, decodeRecord, hexToBytes, parseReadResponse,
  readHistory, summarizeHistory, toScanData, tripTitle,
} from '../../lib/tools/metro-card';

const NOW = new Date(2026, 11, 22, 12);
const IDM = [1, 2, 3, 4, 5, 6, 7, 8];
const METRO = [0x08, 0x52, 0x10, 0x00];
const TOPUP = [0x1d, 0x60, 0x02, 0x01];
const RAPID_TOPUP = [0x42, 0x60, 0x02, 0x00];
const BLANK = Array(16).fill(0);

// Synthetic records built from the documented bit layout; no real card data.
const record = ({ header = METRO, year = 26, month = 12, day = 20, hour = 14, from = 90, to = 10, balance = 400 } = {}) => {
  const time = (year << 17) | (month << 13) | (day << 8) | (hour << 3);
  return [
    ...header, (time >> 16) & 0xff, (time >> 8) & 0xff, time & 0xff, 0,
    from, 0, to, balance & 0xff, (balance >> 8) & 0xff, (balance >> 16) & 0xff, 0, 0,
  ];
};
const response = (blocks, { status = [0, 0], idm = IDM } = {}) => {
  const body = blocks.flat();
  return [13 + body.length, 0x07, ...idm, ...status, blocks.length, ...body];
};
const history = (...records) => [...records, ...Array(HISTORY_LENGTH - records.length).fill(BLANK)];
// A card answering both reads; bytes come back signed or unsigned, both work.
const card = (all) => jest.fn(async (command) => response(all.slice(command[15], command[15] + command[13])));

describe('read command', () => {
  it('is a read-only request for the history service', () => {
    const command = buildReadCommand(IDM, 10, 10);
    expect(command[0]).toBe(command.length);
    expect(command.slice(1, 14)).toEqual([0x06, ...IDM, 1, 0x0f, 0x22, 10]);
    expect(command.slice(14, 18)).toEqual([0x80, 10, 0x80, 11]);
    expect(command).toHaveLength(34);
  });

  it('reads a card id from hex', () => {
    expect(hexToBytes('0102FF')).toEqual([1, 2, 255]);
    expect(hexToBytes('xyz')).toEqual([]);
    expect(hexToBytes(undefined)).toEqual([]);
  });
});

describe('response frame', () => {
  it('returns the records', () => {
    expect(parseReadResponse(response([record(), record()]), IDM, 10)).toHaveLength(2);
  });

  it.each([
    ['short', [1, 2, 3]],
    ['refused by the card', response([record()], { status: [0xff, 0xa6] })],
    ['from another card', response([record()], { idm: [9, 9, 9, 9, 9, 9, 9, 9] })],
    ['cut off', response([record()]).slice(0, 20)],
    ['missing', undefined],
  ])('rejects a frame that is %s', (_, frame) => {
    expect(parseReadResponse(frame, IDM, 10)).toBeNull();
  });
});

describe('records', () => {
  it('decodes time, stations and balance', () => {
    expect(decodeRecord(record({ balance: 1234 }), NOW)).toEqual({
      kind: 'metro', at: '2026-12-20T14:00:00', from_code: 90, to_code: 10, balance_minor: 123400,
    });
  });

  it('reads the balance little-endian across three bytes', () => {
    expect(decodeRecord(record({ balance: 0x012345 }), NOW).balance_minor).toBe(0x012345 * 100);
  });

  it('knows both kinds of top up and leaves others unnamed', () => {
    expect(decodeRecord(record({ header: TOPUP }), NOW).kind).toBe('topup');
    expect(decodeRecord(record({ header: RAPID_TOPUP }), NOW).kind).toBe('topup');
    expect(decodeRecord(record({ header: [9, 9, 9, 9] }), NOW).kind).toBe('other');
  });

  it.each([
    ['blank', BLANK],
    ['short', [1, 2, 3]],
    ['month 13', record({ month: 13 })],
    ['31 November', record({ month: 11, day: 31 })],
    ['day 0', record({ day: 0 })],
    ['hour 25', record({ hour: 25 })],
    ['before 2020', record({ year: 15 })],
    ['far in the future', record({ year: 40 })],
    ['an impossible balance', record({ balance: 900000 })],
  ])('refuses %s', (_, bytes) => {
    expect(decodeRecord(bytes, NOW)).toBeNull();
  });

  it('names stations, and says so when a code is unknown', () => {
    expect(tripTitle({ kind: 'metro', from_code: 90, to_code: 10 })).toBe('Uttara North to Motijheel');
    expect(tripTitle({ kind: 'metro', from_code: 13, to_code: 65 })).toBe('Unknown station (13) to Mirpur 10');
    expect(tripTitle({ kind: 'bus_ride', from_code: 13, to_code: 28 })).toBe('Bus, Mohanagar to FDC');
    expect(tripTitle({ kind: 'topup' })).toBe('Top up');
  });
});

describe('history', () => {
  it('takes the balance from the newest record and fares from the differences', () => {
    const summary = summarizeHistory(history(
      record({ balance: 300 }), record({ balance: 400 }), record({ header: TOPUP, balance: 500 }),
    ), NOW);
    expect(summary.balance_minor).toBe(30000);
    // The oldest record has nothing to compare with.
    expect(summary.trips.map((t) => t.amount_minor)).toEqual([-10000, -10000, null]);
    expect(summary.partial).toBe(false);
  });

  it('claims no balance when the newest record is unreadable', () => {
    const summary = summarizeHistory(history(record({ month: 0 }), record()), NOW);
    expect(summary.balance_minor).toBeNull();
    expect(summary.trips).toHaveLength(1);
    expect(summary.partial).toBe(true);
  });

  it('claims no fare across an unreadable record', () => {
    const summary = summarizeHistory(history(record({ balance: 100 }), record({ day: 0 }), record({ balance: 500 })), NOW);
    expect(summary.trips.map((t) => t.amount_minor)).toEqual([null, null]);
  });

  it('claims no fare when the records are not in time order', () => {
    const summary = summarizeHistory(history(record({ day: 1, balance: 300 }), record({ day: 2, balance: 400 })), NOW);
    expect(summary.trips[0].amount_minor).toBeNull();
  });

  it('claims no fare when the balance moves the wrong way', () => {
    const summary = summarizeHistory(history(
      record({ balance: 500 }), record({ header: TOPUP, balance: 100 }), record({ balance: 400 }),
    ), NOW);
    expect(summary.trips.map((t) => t.amount_minor)).toEqual([null, null, null]);
  });
});

describe('reading a card', () => {
  const rides = Array.from({ length: HISTORY_LENGTH }, (_, i) => record({ balance: 100 + i * 10 }));

  it('reads all twenty records in two requests', async () => {
    const transceive = card(rides);
    const summary = await readHistory(transceive, IDM, NOW);
    expect(transceive).toHaveBeenCalledTimes(2);
    expect(summary.trips).toHaveLength(20);
    expect(summary.balance_minor).toBe(10000);
    expect(summary.partial).toBe(false);
  });

  it('keeps the first half when the card is taken away mid-read', async () => {
    const transceive = card(rides);
    const flaky = jest.fn().mockImplementationOnce(transceive).mockRejectedValue(new Error('transceive fail'));
    const summary = await readHistory(flaky, IDM, NOW);
    expect(summary.trips).toHaveLength(10);
    expect(summary.partial).toBe(true);
    expect(summary.trips[9].amount_minor).toBeNull();
  });

  it.each([
    ['lost', async () => { throw new Error('transceive fail'); }],
    ['unknown', async () => response([BLANK], { status: [0xff, 0xa6] })],
    ['unknown', async () => response(Array(10).fill(Array(16).fill(0xee)))],
    ['empty', async (c) => response(Array(c[13]).fill(BLANK))],
  ])('reports %s', async (code, transceive) => {
    await expect(readHistory(transceive, IDM, NOW)).rejects.toMatchObject({ code });
  });

  it('does not talk to a card without a proper id', async () => {
    const transceive = jest.fn();
    await expect(readHistory(transceive, [], NOW)).rejects.toBeInstanceOf(CardError);
    expect(transceive).not.toHaveBeenCalled();
  });

  it('saves no card id', async () => {
    const data = toScanData(await readHistory(card(rides), IDM, NOW), NOW);
    expect(Object.keys(data).sort()).toEqual(['balance_minor', 'partial', 'read_at', 'trips']);
    expect(Object.keys(data.trips[0]).sort()).toEqual(['amount_minor', 'at', 'balance_minor', 'from_code', 'kind', 'to_code']);
    expect(JSON.stringify(data).length).toBeLessThan(60000);
  });
});

describe('NFC access', () => {
  const originalOS = Platform.OS;
  afterEach(() => {
    Platform.OS = originalOS;
    delete NativeModules.NfcManager;
    jest.resetModules();
    jest.dontMock('react-native-nfc-manager');
  });

  // Fresh copies, because the reader remembers whether the module loaded.
  const load = (nfc) => {
    jest.resetModules();
    const RN = require('react-native');
    if (nfc) {
      RN.Platform.OS = 'android';
      RN.NativeModules.NfcManager = {};
      jest.doMock('react-native-nfc-manager', () => ({
        default: nfc,
        NfcTech: { NfcF: 'NfcF', NfcA: 'NfcA', NfcB: 'NfcB', NfcV: 'NfcV' },
        NfcAdapter: {},
      }));
    }
    return require('../../components/tools/metro-card/nfcReader');
  };
  const fakeNfc = (over = {}) => ({
    isSupported: jest.fn(async () => true),
    start: jest.fn(async () => {}),
    isEnabled: jest.fn(async () => true),
    requestTechnology: jest.fn(async () => 'NfcF'),
    getTag: jest.fn(async () => ({ id: '0102030405060708' })),
    transceive: card(Array(HISTORY_LENGTH).fill(record())),
    cancelTechnologyRequest: jest.fn(async () => {}),
    ...over,
  });

  it('says unavailable without the native module (Expo Go, iOS) instead of throwing', async () => {
    const reader = load(null);
    await expect(reader.getNfcState()).resolves.toBe('unavailable');
    await expect(reader.scanCard()).rejects.toMatchObject({ code: 'unavailable' });
    expect(() => reader.cancelScan()).not.toThrow();
  });

  it.each([
    ['unsupported', { isSupported: async () => false }],
    ['off', { isEnabled: async () => false }],
    ['error', { start: async () => { throw new Error('no activity'); } }],
    ['ready', {}],
  ])('reports the phone as %s', async (state, over) => {
    await expect(load(fakeNfc(over)).getNfcState()).resolves.toBe(state);
  });

  it('reads a card and always releases the reader', async () => {
    const nfc = fakeNfc();
    await expect(load(nfc).scanCard()).resolves.toMatchObject({ balance_minor: 40000 });
    expect(nfc.cancelTechnologyRequest).toHaveBeenCalledTimes(2); // before and after
  });

  it.each([
    ['unknown', { requestTechnology: async () => 'NfcA' }],
    ['lost', { requestTechnology: async () => null }],
    ['lost', { getTag: async () => { throw new Error('no reference'); } }],
  ])('turns a bad tap into %s', async (code, over) => {
    const nfc = fakeNfc(over);
    await expect(load(nfc).scanCard()).rejects.toMatchObject({ code });
    expect(nfc.cancelTechnologyRequest).toHaveBeenCalledTimes(2);
  });

  it('can be cancelled while waiting for a card', async () => {
    let reject;
    const nfc = fakeNfc({
      requestTechnology: jest.fn(() => new Promise((_, r) => { reject = r; })),
      cancelTechnologyRequest: jest.fn(async () => { reject?.(new Error('cancelled')); }),
    });
    const reader = load(nfc);
    const scan = reader.scanCard();
    await new Promise((r) => setTimeout(r, 0));
    reader.cancelScan();
    await expect(scan).rejects.toMatchObject({ code: 'cancelled' });
    expect(nfc.transceive).not.toHaveBeenCalled();
  });
});

describe('install on phones without NFC', () => {
  it('keeps the NFC hardware optional', () => {
    const fs = require('fs');
    const manifest = fs.readFileSync(require.resolve('react-native-nfc-manager/android/src/main/AndroidManifest.xml'), 'utf8');
    expect(manifest).toMatch(/android\.hardware\.nfc" android:required="false"/);
    const { expo } = require('../../app.json');
    expect(JSON.stringify(expo)).not.toContain('android.hardware.nfc');
  });
});
