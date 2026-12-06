import { parseAmountInput, fromServer, toServer, toInputText, percentOf, toDisplayNumber } from '../lib/money';

describe('parseAmountInput', () => {
  test.each([
    ['100', 10000], ['1,234.5', 123450], ['0.07', 7], ['.5', 50], ['12.', 1200], [' 99.99 ', 9999],
  ])('%s -> %i', (input, minor) => expect(parseAmountInput(input)).toBe(minor));

  test.each([[''], ['.'], ['abc'], ['1.234'], ['-5'], ['1e3'], [null]])('rejects %p', (input) =>
    expect(parseAmountInput(input)).toBeNull());

  test('classic float traps are exact', () => {
    expect(parseAmountInput('0.1') + parseAmountInput('0.2')).toBe(parseAmountInput('0.3'));
    expect(parseAmountInput('1.15')).toBe(115);
    expect(parseAmountInput('19.99') * 3).toBe(5997);
  });
});

describe('server conversion', () => {
  test('fromServer is exact for two-decimal values', () => {
    expect(fromServer(1.15)).toBe(115);
    expect(fromServer('1234.56')).toBe(123456);
    expect(fromServer(0.29)).toBe(29);
    expect(fromServer(null)).toBe(0);
  });
  test('toServer produces fixed two-decimal strings', () => {
    expect(toServer(5)).toBe('0.05');
    expect(toServer(123450)).toBe('1234.50');
    expect(toServer(-250)).toBe('-2.50');
  });
  test('round trip over many values', () => {
    for (let m = 0; m < 20000; m += 37) expect(fromServer(toServer(m))).toBe(m);
  });
});

describe('display helpers', () => {
  test('toInputText drops trailing zeros', () => {
    expect(toInputText(1200)).toBe('12');
    expect(toInputText(1250)).toBe('12.5');
    expect(toInputText(1205)).toBe('12.05');
  });
  test('toDisplayNumber', () => expect(toDisplayNumber(12345)).toBe(123.45));
  test('percentOf rounds to nearest minor unit', () => {
    expect(percentOf(100000, '1.85')).toBe(1850);
    expect(percentOf(10001, '1.85')).toBe(185);
    expect(percentOf(500, 'x')).toBe(0);
  });
});
