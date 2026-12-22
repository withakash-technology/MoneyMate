import * as FileSystem from 'expo-file-system/legacy';
import { warrantyExpiry, parseMonths, parsePrice, warrantyRows } from '../../lib/tools/warranty';
import plan from '../../lib/tools/planners/warranty';
import { photoUri, photoExists, savePhoto, deletePhoto, discardPicked } from '../../components/tools/warranty/photoStore';

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///docs/',
  cacheDirectory: 'file:///cache/',
  getInfoAsync: jest.fn(),
  makeDirectoryAsync: jest.fn(),
  copyAsync: jest.fn(),
  deleteAsync: jest.fn(),
}));

const now = new Date(2026, 11, 22, 12, 0);
const windowEnd = new Date(2027, 0, 21);
const item = (id, purchase, months, title = 'Fridge') => ({ id, kind: 'warranty', title, data: { purchase, months } });

describe('expiry', () => {
  test('adds months and clamps at short months', () => {
    expect(warrantyExpiry('2027-01-31', 1)).toBe('2027-02-28');
    expect(warrantyExpiry('2028-01-31', 1)).toBe('2028-02-29');
    expect(warrantyExpiry('2028-02-29', 12)).toBe('2029-02-28');
    expect(warrantyExpiry('2026-08-31', 6)).toBe('2027-02-28');
    expect(warrantyExpiry('2026-12-22', 24)).toBe('2028-12-22');
  });

  test('rejects bad input', () => {
    expect(warrantyExpiry('2027-01-31', 0)).toBeNull();
    expect(warrantyExpiry('', 12)).toBeNull();
    expect(parseMonths('12')).toBe(12);
    expect(parseMonths('0')).toBeNull();
    expect(parseMonths('1.5')).toBeNull();
    expect(parseMonths('601')).toBeNull();
  });

  test('price is optional and kept in minor units', () => {
    expect(parsePrice('')).toBeNull();
    expect(parsePrice('45,999.50')).toBe(4599950);
    expect(parsePrice('abc')).toBeUndefined();
  });

  test('running first by soonest end, ended last', () => {
    const rows = warrantyRows([
      item('old', '2020-01-01', 12), item('long', '2026-01-01', 60), item('short', '2026-01-01', 13), item('recent', '2025-01-01', 12),
    ], now);
    expect(rows.map((r) => r.item.id)).toEqual(['short', 'long', 'recent', 'old']);
  });
});

test('planner: 30 and 7 days before, nothing in the past', () => {
  // ends 2027-01-25: 30 days before = Dec 26, 7 days before = Jan 18
  const out = plan({ items: [item('w1', '2026-01-25', 12), item('w2', '2025-12-25', 12), item('gone', '2024-01-01', 6)], now, windowEnd });
  expect(out.map((r) => r.id)).toEqual(['warranty-w1-30', 'warranty-w1-7']);
  expect(out[0].date).toEqual(new Date(2026, 11, 26, 9));
  expect(out[1].date).toEqual(new Date(2027, 0, 18, 9));
  expect(out[0].body).toContain('Fridge');
});

describe('receipt photos', () => {
  beforeEach(() => jest.clearAllMocks());

  test('copies into the app folder and returns only the file name', async () => {
    const name = await savePhoto('file:///cache/picked', 'IMG 01.PNG');
    expect(name).toMatch(/^[0-9a-f-]+\.png$/);
    expect(FileSystem.copyAsync).toHaveBeenCalledWith({ from: 'file:///cache/picked', to: `file:///docs/warranty/${name}` });
  });

  test('a missing file or a name that is a path is handled', async () => {
    expect(photoUri('../../databases/app.db')).toBeNull();
    FileSystem.getInfoAsync.mockResolvedValueOnce({ exists: false });
    expect(await photoExists('abc.jpg')).toBe(false);
    FileSystem.getInfoAsync.mockRejectedValueOnce(new Error('nope'));
    expect(await photoExists('abc.jpg')).toBe(false);
    expect(await photoExists(null)).toBe(false);
  });

  test('delete never throws and only touches its own files', async () => {
    await deletePhoto(null);
    await discardPicked('file:///sdcard/DCIM/original.jpg');
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
    FileSystem.deleteAsync.mockRejectedValueOnce(new Error('busy'));
    await expect(deletePhoto('abc.jpg')).resolves.toBeUndefined();
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith('file:///docs/warranty/abc.jpg', { idempotent: true });
  });
});
