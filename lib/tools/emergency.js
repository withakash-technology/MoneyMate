import { parseDay, toDay } from './countdown';

export const KIND = 'emergency_card';

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

// Checked against Bangladesh government pages (December 2026):
// mohpw.gov.bd hotline list, fireservice.gov.bd and dghs.gov.bd.
export const HELPLINES = [
  { number: '999', name: 'National emergency', note: 'Police, fire and ambulance. Free.' },
  { number: '102', name: 'Fire service', note: 'Fire Service and Civil Defence.' },
  { number: '16263', name: 'Health helpline', note: 'Talk to a doctor. Call charges apply.' },
  { number: '109', name: 'Women and children', note: 'Violence or abuse. Free.' },
  { number: '1098', name: 'Child helpline', note: 'Children in need of help. Free.' },
  { number: '333', name: 'Government information', note: 'Government services and information.' },
  { number: '1090', name: 'Disaster warnings', note: 'Weather and flood messages. Free.' },
];

// Whole blood: about four months is the safest common advice in Bangladesh.
export const DONATION_GAP_MONTHS = 4;

export const pickCard = (items = []) =>
  items
    .filter((i) => i.kind === KIND)
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))[0] || null;

export const nextDonationDay = (lastDay) => {
  const last = parseDay(lastDay);
  if (!last) return null;
  const month = last.getMonth() + DONATION_GAP_MONTHS;
  const lastOfMonth = new Date(last.getFullYear(), month + 1, 0).getDate();
  return toDay(new Date(last.getFullYear(), month, Math.min(last.getDate(), lastOfMonth), 12));
};

// Digits, a leading + and * or # only, so nothing odd reaches the dialer.
export const cleanPhone = (phone) => {
  const s = String(phone || '').trim();
  const digits = s.replace(/[^0-9*#]/g, '');
  return digits && s.startsWith('+') ? `+${digits}` : digits;
};

export const dialUrl = (phone) => {
  const n = cleanPhone(phone);
  return n ? `tel:${n.replace(/#/g, '%23')}` : null;
};

export const shareText = (card = {}) => {
  const lines = ['Emergency card'];
  const add = (label, value) => { if (value) lines.push(`${label}: ${value}`); };
  add('Name', card.name);
  add('Blood group', card.bloodGroup);
  add('Allergies or conditions', card.conditions);
  add('Address', card.address);
  const contacts = (card.contacts || []).filter((c) => c.name || c.phone);
  if (contacts.length) {
    lines.push('', 'Emergency contacts');
    for (const c of contacts) {
      const who = c.relation ? `${c.name} (${c.relation})` : c.name;
      lines.push(`${who}: ${c.phone}`);
    }
  }
  lines.push('', 'National emergency: 999');
  return lines.join('\n');
};
