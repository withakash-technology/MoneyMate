import { parseAmountInput } from './money';

// Turns one SMS into a SUGGESTED transaction (or null when it is not a
// recognised money message). Pure: no I/O, nothing is stored or logged here.
//
// NOTE: the message formats below are written from commonly seen English
// bKash / Nagad / Rocket / bank texts, NOT from real samples. They are
// deliberately table-driven so a rule is a one-line edit: see RULES below.
// Anything unrecognised returns null - we would rather miss a message than
// invent a wrong transaction.

// Senders the inbox reader looks for (case-insensitive "contains").
export const DEFAULT_MOBILE_SENDERS = ['bKash', 'NAGAD', '16216', 'Rocket'];
export const DEFAULT_BANK_SENDERS = [
  'BRACBANK', 'DBBL', 'CITYBANK', 'EBLSMS', 'MTB', 'PBLPBL', 'SCB', 'UCB', 'IBBL', 'ISLAMIBANK', 'SONALI', 'PRIMEBANK', 'BankAsia',
];
export const DEFAULT_SENDERS = [...DEFAULT_MOBILE_SENDERS, ...DEFAULT_BANK_SENDERS];

// Default category ids (constants/defaultCategories.js).
const CAT = {
  bills: '00000000-0000-0000-0001-000000000005',
  other_expense: '00000000-0000-0000-0001-000000000009',
  fees: '00000000-0000-0000-0001-000000000010',
  other_income: '00000000-0000-0000-0002-000000000006',
};
export const SMS_CATEGORIES = CAT;

const CUR = '(?:Tk\\.?|BDT|TAKA|৳)';
const NUM = '[\\d,]+(?:\\.\\d{1,2})?';
const AMOUNT_RE = new RegExp(`${CUR}\\s*:?\\s*(${NUM})`, 'i');
// Fee / balance figures must never be mistaken for the amount.
const NOISE_RE = new RegExp(`\\b(?:available\\s+)?(?:fee|charge|vat|balance|bal|commission)s?\\s*[:\\-]?\\s*${CUR}\\s*${NUM}`, 'gi');
const FEE_RE = new RegExp(`\\b(?:fee|charge)s?\\s*[:\\-]?\\s*${CUR}\\s*(${NUM})`, 'i');
const TRX_RE = /(?:Trx\s*ID|Txn\s*ID|Trans(?:action)?\s*ID|TrxId|TxnId|Ref(?:erence)?\s*(?:No|ID)?)\s*[:\-]?\s*([A-Za-z0-9]{6,})/i;
const PHONE = '\\+?(?:88)?01[3-9][\\dXx*]{8}';
const PARTY_RE = new RegExp(`(?:\\b(?:to|from)|Receiver|Sender|Merchant|Agent)\\s*:?\\s*(${PHONE}|[A-Za-z][A-Za-z0-9 &._'-]{1,40}?)(?=\\s*(?:\\.\\s|\\.$|,|;|\\bFee\\b|\\bCharge\\b|\\bBalance\\b|\\bTrx|\\bTxn|\\bat\\b|\\bon\\b|\\bsuccessful|\\bTk\\b|\\bBDT\\b|$))`, 'i');
const DATE_RE = /(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?)?/i;

// Never suggest from these.
const IGNORE_RE = /\b(otp|one[- ]time|verification code|passcode|pin\b|failed|unsuccessful|insufficient|declined|reversed|request)\b/i;

// One line per message shape. First match wins, so order matters.
//   match:     regex on the body
//   wallets:   which senders it applies to
//   kind:      'expense' | 'income' | 'transfer'
//   direction: transfers only. 'out' = from the wallet to Cash, 'in' = Cash to the wallet
//   title:     (counterparty) => suggested title
//   category:  default category id hint
export const RULES = [
  { id: 'cash_out', wallets: ['bkash', 'nagad', 'rocket'], match: /cash\s*-?\s*out/i, kind: 'transfer', direction: 'out', title: () => 'Cash out', category: null },
  { id: 'cash_in', wallets: ['bkash', 'nagad', 'rocket'], match: /cash\s*-?\s*in\b|add\s*money/i, kind: 'transfer', direction: 'in', title: () => 'Cash in', category: null },
  { id: 'recharge', wallets: ['bkash', 'nagad', 'rocket'], match: /\b(mobile\s*)?(recharge|top-?\s*up)\b/i, kind: 'expense', title: () => 'Mobile recharge', category: CAT.bills },
  { id: 'bill', wallets: ['bkash', 'nagad', 'rocket'], match: /\bbill\s*(payment|paid|pay)\b|\bpaid\s+bill\b/i, kind: 'expense', title: (p) => (p ? `Bill: ${p}` : 'Bill payment'), category: CAT.bills },
  { id: 'payment', wallets: ['bkash', 'nagad', 'rocket'], match: /\b(you have paid|payment)\b/i, kind: 'expense', title: (p) => (p ? `Payment to ${p}` : 'Payment'), category: CAT.other_expense },
  { id: 'send_money', wallets: ['bkash', 'nagad', 'rocket'], match: /you have sent|send\s*money|money\s*sent|\bsent\s+(?:tk|bdt|৳)|transfer(?:red)?\s+(?:tk|bdt|৳)/i, kind: 'expense', title: (p) => (p ? `Sent to ${p}` : 'Money sent'), category: CAT.other_expense },
  { id: 'received', wallets: ['bkash', 'nagad', 'rocket'], match: /you have received|money\s*received|received\s+(?:money|tk|bdt|৳)|\bcredited\b/i, kind: 'income', title: (p) => (p ? `Received from ${p}` : 'Money received'), category: CAT.other_income },
  { id: 'bank_debit', wallets: ['bank'], match: /\b(debited|withdrawn|withdrawal|purchase|spent|paid)\b/i, kind: 'expense', title: (p) => (p ? `Bank: ${p}` : 'Bank debit'), category: CAT.other_expense },
  { id: 'bank_credit', wallets: ['bank'], match: /\b(credited|deposited|deposit|received)\b/i, kind: 'income', title: (p) => (p ? `Bank: ${p}` : 'Bank credit'), category: CAT.other_income },
];

export const walletKindFromAddress = (address) => {
  const a = String(address || '').toLowerCase();
  if (a.includes('bkash')) return 'bkash';
  if (a.includes('nagad')) return 'nagad';
  if (a.includes('rocket') || a.includes('16216')) return 'rocket';
  return DEFAULT_BANK_SENDERS.some((s) => a.includes(s.toLowerCase())) ? 'bank' : null;
};

const parseMoney = (text) => (text == null ? null : parseAmountInput(String(text).replace(/\.$/, '')));

const parseDate = (text, fallbackMs) => {
  const m = DATE_RE.exec(text);
  if (m) {
    const [, d, mo, y, hh, mi, ap] = m;
    let h = hh == null ? 0 : Number(hh);
    if (ap) h = (h % 12) + (/pm/i.test(ap) ? 12 : 0);
    const day = Number(d); const month = Number(mo);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && h < 24) {
      const date = new Date(Number(y), month - 1, day, h, mi == null ? 0 : Number(mi));
      if (!Number.isNaN(date.getTime()) && date.getMonth() === month - 1) return date.toISOString();
    }
  }
  const ms = Number(fallbackMs);
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : new Date().toISOString();
};

const cleanParty = (s) => (s ? String(s).trim().replace(/[.,;:]+$/, '') : null) || null;

// -> null | { sms_id, kind, direction?, amount_minor, fee_minor, counterparty,
//             trxId, wallet_kind, title, date, category_hint, rule }
export const parseSms = ({ id, address, body, date } = {}) => {
  if (!body || typeof body !== 'string') return null;
  const wallet_kind = walletKindFromAddress(address);
  if (!wallet_kind) return null;
  if (IGNORE_RE.test(body)) return null;

  const rule = RULES.find((r) => r.wallets.includes(wallet_kind) && r.match.test(body));
  if (!rule) return null;

  const stripped = body.replace(NOISE_RE, ' ');
  const amountMatch = AMOUNT_RE.exec(stripped);
  const amount_minor = amountMatch ? parseMoney(amountMatch[1]) : null;
  if (!amount_minor || amount_minor <= 0) return null;

  const feeMatch = FEE_RE.exec(body);
  const fee_minor = (feeMatch && parseMoney(feeMatch[1])) || 0;
  const trxMatch = TRX_RE.exec(body);
  const trxId = trxMatch ? trxMatch[1].toUpperCase() : null;
  // Wallet messages always carry a transaction id; without one we cannot
  // dedupe reliably, so only banks may fall back to the SMS id.
  if (!trxId && wallet_kind !== 'bank') return null;
  if (!trxId && id == null) return null;

  const partyMatch = PARTY_RE.exec(stripped);
  const counterparty = cleanParty(partyMatch && partyMatch[1]);

  const out = {
    sms_id: id == null ? null : String(id),
    kind: rule.kind,
    amount_minor,
    fee_minor,
    counterparty,
    trxId,
    wallet_kind,
    title: rule.title(counterparty),
    date: parseDate(body, date),
    category_hint: rule.category,
    rule: rule.id,
  };
  if (rule.direction) out.direction = rule.direction;
  return out;
};

// The identity used to avoid suggesting (or saving) the same thing twice.
export const refOf = (s) => (s.trxId ? s.trxId : s.sms_id != null ? `sms:${s.sms_id}` : null);

// Parse many messages; drops unrecognised ones and duplicates (same ref).
export const parseMany = (messages) => {
  const seen = new Set();
  const out = [];
  for (const m of messages || []) {
    const s = parseSms(m);
    if (!s) continue;
    const ref = refOf(s);
    if (!ref || seen.has(ref)) continue;
    seen.add(ref);
    out.push({ ...s, ref });
  }
  return out;
};
