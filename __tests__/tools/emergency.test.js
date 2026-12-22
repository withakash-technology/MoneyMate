import { HELPLINES, cleanPhone, dialUrl, nextDonationDay, pickCard, shareText } from '../../lib/tools/emergency';

describe('phone', () => {
  test('keeps only dialable characters', () => {
    expect(cleanPhone('+880 1712-345 678')).toBe('+8801712345678');
    expect(cleanPhone('(02) 555')).toBe('02555');
    expect(dialUrl('999')).toBe('tel:999');
    expect(dialUrl('*123#')).toBe('tel:*123%23');
    expect(dialUrl('abc')).toBeNull();
  });
});

describe('blood donation', () => {
  test('about four months later, clamped to the month end', () => {
    expect(nextDonationDay('2026-01-15')).toBe('2026-05-15');
    expect(nextDonationDay('2026-10-31')).toBe('2027-02-28');
    expect(nextDonationDay('2027-10-31')).toBe('2028-02-29');
    expect(nextDonationDay(null)).toBeNull();
  });
});

describe('card', () => {
  test('share text lists only what is filled', () => {
    const text = shareText({ name: 'Rahim', bloodGroup: 'B+', contacts: [{ name: 'Karim', relation: 'Brother', phone: '01700000000' }] });
    expect(text).toContain('Blood group: B+');
    expect(text).toContain('Karim (Brother): 01700000000');
    expect(text).not.toContain('Address');
  });

  test('newest card wins and helplines are unique', () => {
    expect(pickCard([{ id: 'a', kind: 'emergency_card', updated_at: '1' }, { id: 'b', kind: 'emergency_card', updated_at: '2' }]).id).toBe('b');
    expect(pickCard([])).toBeNull();
    expect(new Set(HELPLINES.map((h) => h.number)).size).toBe(HELPLINES.length);
    expect(HELPLINES[0].number).toBe('999');
  });
});
