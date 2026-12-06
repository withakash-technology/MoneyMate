import { parseSms, parseMany, refOf } from '../lib/smsParser';

// SYNTHETIC - replace with a real masked SMS
// Every fixture below is invented from commonly seen formats, not real messages.

const bk = (body, extra = {}) => ({ id: '1', address: 'bKash', body, date: Date.UTC(2026, 11, 12, 4, 0), ...extra });
const ng = (body, extra = {}) => ({ id: '2', address: 'NAGAD', body, date: Date.UTC(2026, 11, 12, 4, 0), ...extra });
const bank = (body, extra = {}) => ({ id: '3', address: 'BRACBANK', body, date: Date.UTC(2026, 11, 12, 4, 0), ...extra });

describe('smsParser', () => {
  test('bKash send money with fee and local date', () => {
    // SYNTHETIC - replace with a real masked SMS
    const s = parseSms(bk('You have sent Tk 1,500.50 to 01712XXXXXX. Fee Tk 5.00. Balance Tk 2,000.00. TrxID 9AB12CD34E at 12/12/2026 10:30'));
    expect(s).toMatchObject({ kind: 'expense', amount_minor: 150050, fee_minor: 500, counterparty: '01712XXXXXX', trxId: '9AB12CD34E', wallet_kind: 'bkash' });
    expect(new Date(s.date).getFullYear()).toBe(2026);
    expect(new Date(s.date).getHours()).toBe(10);
  });

  test('bKash payment', () => {
    // SYNTHETIC - replace with a real masked SMS
    const s = parseSms(bk('Payment Tk 250.00 to Star Cafe successful. Fee Tk 0.00. Balance Tk 900.00. TrxID 8QW77ER55T at 05/01/2026 19:05'));
    expect(s).toMatchObject({ kind: 'expense', amount_minor: 25000, fee_minor: 0, counterparty: 'Star Cafe', trxId: '8QW77ER55T' });
  });

  test('bKash cash out is a transfer out of the wallet with a fee', () => {
    // SYNTHETIC - replace with a real masked SMS
    const s = parseSms(bk('Cash Out Tk 2,000.00 to 01819XXXXXX successful. Fee Tk 37.00. Balance Tk 100.00. TrxID 7CO11OUT22 at 03/03/2026 12:00'));
    expect(s).toMatchObject({ kind: 'transfer', direction: 'out', amount_minor: 200000, fee_minor: 3700, trxId: '7CO11OUT22' });
  });

  test('bKash cash in is a transfer into the wallet', () => {
    // SYNTHETIC - replace with a real masked SMS
    const s = parseSms(bk('Cash In Tk 3,000.00 from 01911XXXXXX successful. Fee Tk 0.00. Balance Tk 3,100.00. TrxID 6CI99IN001 at 04/03/2026 09:00'));
    expect(s).toMatchObject({ kind: 'transfer', direction: 'in', amount_minor: 300000, counterparty: '01911XXXXXX' });
  });

  test('bKash received money is income and ignores the fee/balance figures', () => {
    // SYNTHETIC - replace with a real masked SMS
    const s = parseSms(bk('You have received Tk 700.00 from 01611XXXXXX. Fee Tk 0.00. Balance Tk 5,700.00. TrxID 5RC33MON44 at 06/03/2026 21:15'));
    expect(s).toMatchObject({ kind: 'income', amount_minor: 70000, counterparty: '01611XXXXXX', trxId: '5RC33MON44' });
  });

  test('bill payment and mobile recharge are expenses in Bills', () => {
    // SYNTHETIC - replace with a real masked SMS
    const bill = parseSms(bk('Bill Payment Tk 1,250.00 to DESCO successful. Fee Tk 0.00. Balance Tk 10.00. TrxID 4BL55PAY66 at 07/03/2026 08:00'));
    expect(bill).toMatchObject({ kind: 'expense', amount_minor: 125000, category_hint: '00000000-0000-0000-0001-000000000005' });
    // SYNTHETIC - replace with a real masked SMS
    const rc = parseSms(bk('Mobile Recharge Tk 50.00 to 01711XXXXXX successful. Balance Tk 10.00. TrxID 3RE77CHG88 at 07/03/2026 08:30'));
    expect(rc).toMatchObject({ kind: 'expense', amount_minor: 5000, title: 'Mobile recharge' });
  });

  test('Nagad sent / received / cash out styles', () => {
    // SYNTHETIC - replace with a real masked SMS
    const sent = parseSms(ng('Money Sent. Amount: Tk 500.00 Receiver: 01712XXXXXX Fee: Tk 5.00 TxnID: 7NG12SENT3 Balance: Tk 90.00 12/12/2026 10:00'));
    expect(sent).toMatchObject({ kind: 'expense', amount_minor: 50000, fee_minor: 500, counterparty: '01712XXXXXX', wallet_kind: 'nagad', trxId: '7NG12SENT3' });
    // SYNTHETIC - replace with a real masked SMS
    const rec = parseSms(ng('Money Received. Amount: Tk 1,000.00 Sender: 01512XXXXXX TxnID: 7NG98RCVD1 Balance: Tk 1,100.00 12/12/2026 11:00'));
    expect(rec).toMatchObject({ kind: 'income', amount_minor: 100000, counterparty: '01512XXXXXX' });
    // SYNTHETIC - replace with a real masked SMS
    const co = parseSms(ng('Cash Out Successful. Amount: Tk 1,000.00 Charge: Tk 14.50 TxnID: 7NG55CASH9 Balance: Tk 20.00 12/12/2026 12:00'));
    expect(co).toMatchObject({ kind: 'transfer', direction: 'out', amount_minor: 100000, fee_minor: 1450 });
  });

  test('bank debit and credit alerts (no trx id: ref falls back to the sms id)', () => {
    // SYNTHETIC - replace with a real masked SMS
    const d = parseSms(bank('BDT 3,200.00 has been debited from your A/C XXXX1234 at DARAZ on 08/03/2026. Available balance BDT 12,000.00', { id: '41' }));
    expect(d).toMatchObject({ kind: 'expense', amount_minor: 320000, wallet_kind: 'bank', trxId: null });
    expect(refOf(d)).toBe('sms:41');
    // SYNTHETIC - replace with a real masked SMS
    const c = parseSms(bank('BDT 50,000.00 credited to your A/C XXXX1234 on 01/03/2026. Available balance BDT 62,000.00', { id: '42' }));
    expect(c).toMatchObject({ kind: 'income', amount_minor: 5000000 });
  });

  test('unknown, OTP, failed and non-money messages are ignored', () => {
    // SYNTHETIC - replace with a real masked SMS
    expect(parseSms(bk('Your bKash verification code is 123456. Do not share.'))).toBeNull();
    expect(parseSms(bk('Get 10% cashback on your next recharge! Dial *247#'))).toBeNull();
    expect(parseSms(bk('Send Money failed. Tk 500.00 insufficient balance. TrxID 1FA22IL333'))).toBeNull();
    expect(parseSms({ id: '9', address: 'Grameenphone', body: 'You have sent Tk 5.00 to 017. TrxID ABCDEF12' })).toBeNull();
    expect(parseSms(bk('You have sent to 01712XXXXXX.'))).toBeNull();
    expect(parseSms({ address: 'bKash' })).toBeNull();
    expect(parseSms(undefined)).toBeNull();
  });

  test('a wallet message without a transaction id is ignored', () => {
    // SYNTHETIC - replace with a real masked SMS
    expect(parseSms(bk('You have sent Tk 100.00 to 01712XXXXXX. Fee Tk 0.00.'))).toBeNull();
  });

  test('parseMany dedupes by trxId and falls back to the sms date when none in text', () => {
    // SYNTHETIC - replace with a real masked SMS
    const a = bk('You have received Tk 100.00 from 01611XXXXXX. TrxID 2DU11PE222', { id: '10' });
    const b = bk('You have received Tk 100.00 from 01611XXXXXX. TrxID 2DU11PE222', { id: '11' });
    const out = parseMany([a, b, bk('hello')]);
    expect(out).toHaveLength(1);
    expect(out[0].ref).toBe('2DU11PE222');
    expect(out[0].date).toBe(new Date(a.date).toISOString());
  });
});
