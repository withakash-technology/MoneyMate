import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import Sheet from '../ui/Sheet';
import SheetHeader from '../ui/SheetHeader';
import Input from '../ui/Input';
import Button from '../ui/Button';
import Chip from '../ui/Chip';
import { COLORS, FONT, SPACING } from '../../constants/theme';
import { parseAmountInput, toInputText } from '../../lib/money';
import { KIND_LABELS } from '../../lib/debts';
import { logError } from '../../lib/log';
import { getDb } from '../../lib/db/expo';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const toDateText = (iso) => (iso ? String(iso).slice(0, 10) : '');

// Add or edit one debt entry. `entry` set = edit. `kind` = preset for a new one.
const EntrySheet = ({ visible, kind, entry, onClose, onSubmit }) => {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [due, setDue] = useState('');
  const [walletId, setWalletId] = useState(null);
  const [wallets, setWallets] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const activeKind = entry?.kind || kind;

  useEffect(() => {
    if (!visible) return;
    setAmount(entry ? toInputText(entry.amount_minor) : '');
    setNote(entry?.note || '');
    setDue(toDateText(entry?.due_date));
    setWalletId(entry?.wallet_id || null);
    setError('');
  }, [visible, entry]);

  useEffect(() => {
    if (!visible) return undefined;
    let live = true;
    (async () => {
      try {
        const db = await getDb();
        const rows = await db.all('SELECT id, name FROM wallets WHERE is_archived = 0 ORDER BY sort_order, name');
        if (live) setWallets(rows);
      } catch (e) {
        // The wallets table may be empty/unavailable; the picker just hides.
        logError('EntrySheet.wallets', e);
        if (live) setWallets([]);
      }
    })();
    return () => { live = false; };
  }, [visible]);

  const submit = async () => {
    const minor = parseAmountInput(amount);
    if (!minor) { setError('Enter a valid amount'); return; }
    if (due.trim() && !DATE_RE.test(due.trim())) { setError('Due date must look like 2026-12-31'); return; }
    setBusy(true);
    try {
      await onSubmit({ kind: activeKind, amountText: amount, note: note.trim(), dueDate: due.trim() || null, walletId });
      onClose();
    } catch (e) {
      logError('EntrySheet.submit', e);
      setError('Could not save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetHeader title={`${entry ? 'Edit' : 'New'}: ${KIND_LABELS[activeKind] || ''}`} onClose={onClose} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: SPACING.xl, paddingBottom: 40 }}>
        <Input label="Amount" value={amount} onChangeText={(t) => { setAmount(t); setError(''); }} keyboardType="decimal-pad" placeholder="0" variant="surface" />
        <View style={{ height: SPACING.md }} />
        <Input label="Note" value={note} onChangeText={setNote} placeholder="Optional" autoCapitalize="sentences" variant="surface" />
        <View style={{ height: SPACING.md }} />
        <Input label="Due date (optional)" value={due} onChangeText={(t) => { setDue(t); setError(''); }} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" variant="surface" />
        {wallets.length > 0 ? (
          <View style={{ marginTop: SPACING.lg }}>
            <Text style={{ color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13, marginBottom: SPACING.sm }}>Wallet (optional)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: SPACING.sm }}>
              <Chip label="None" selected={!walletId} onPress={() => setWalletId(null)} size="sm" />
              {wallets.map((w) => (
                <Chip key={w.id} label={w.name} selected={walletId === w.id} onPress={() => setWalletId(w.id)} size="sm" />
              ))}
            </ScrollView>
          </View>
        ) : null}
        {error ? <Text style={{ color: COLORS.danger, fontFamily: FONT.medium, fontSize: 13, marginTop: SPACING.md }}>{error}</Text> : null}
        <View style={{ marginTop: SPACING.xl }}>
          <Button title={entry ? 'Save' : 'Add'} onPress={submit} loading={busy} />
        </View>
      </ScrollView>
    </Sheet>
  );
};

export default EntrySheet;
