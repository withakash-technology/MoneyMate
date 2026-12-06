import DateTimePicker from '../ui/DateTimePicker';
import { Alert } from '../../lib/alert';
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, Platform } from 'react-native';
import { COLORS, FONT, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';
import Sheet from '../ui/Sheet';
import SheetHeader from '../ui/SheetHeader';
import Input from '../ui/Input';
import Chip from '../ui/Chip';
import Button from '../ui/Button';
import SegmentedControl from '../ui/SegmentedControl';
import Toggle from '../ui/Toggle';
import { parseAmountInput, toInputText } from '../../lib/money';
import { fmt, safeParse } from '../../utils/date';
import { FREQUENCIES, REMIND_OPTIONS, isRemindOnlyRule } from './billUtils';

const startOfToday = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9, 0, 0);
};

// Add / edit one recurring rule. `bill` null = add. onSave receives the
// fields to pass straight to addRecurring / updateRecurring.
const BillEditor = ({ visible, bill, categories, onClose, onSave, onDelete }) => {
  const editing = !!bill;
  const [type, setType] = useState('expense');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState(null);
  const [frequency, setFrequency] = useState('monthly');
  const [dueDate, setDueDate] = useState(startOfToday());
  const [remind, setRemind] = useState(1);
  const [autoPost, setAutoPost] = useState(false);
  const [active, setActive] = useState(true);
  const [showDate, setShowDate] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Reset the form each time the sheet opens.
  useEffect(() => {
    if (!visible) return;
    setError('');
    setShowDate(false);
    setSaving(false);
    if (bill) {
      setType(bill.type || 'expense');
      setTitle(bill.title || '');
      setAmount(toInputText(bill.amount_minor));
      setCategoryId(bill.category_id || null);
      setFrequency(bill.frequency || 'monthly');
      setDueDate(safeParse(bill.next_due_date || bill.start_date));
      setRemind(bill.remind_days_before ?? null);
      setAutoPost(!isRemindOnlyRule(bill));
      setActive(!!bill.is_active);
    } else {
      setType('expense');
      setTitle('');
      setAmount('');
      setCategoryId(null);
      setFrequency('monthly');
      setDueDate(startOfToday());
      setRemind(1);
      setAutoPost(false);
      setActive(true);
    }
  }, [visible, bill]);

  const cats = useMemo(() => categories.filter((c) => c.type === type), [categories, type]);

  const save = async () => {
    const minor = parseAmountInput(amount);
    if (!minor || minor <= 0) { setError('Enter a valid amount'); return; }
    if (!title.trim()) { setError('Give it a name, like "Rent" or "Netflix"'); return; }
    setSaving(true);
    try {
      await onSave({
        type,
        title: title.trim(),
        amount_minor: minor,
        category_id: categoryId,
        frequency,
        next_due_date: dueDate.toISOString(),
        remind_days_before: remind,
        auto_post: autoPost,
        is_active: active,
        ...(editing ? {} : { start_date: dueDate.toISOString() }),
      });
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = () => {
    Alert.alert('Delete this bill?', 'Transactions already created from it are not removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => onDelete?.(bill) },
    ]);
  };

  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetHeader title={editing ? 'Edit bill' : 'New bill'} onClose={onClose} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge }}>
        <SegmentedControl
          options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]}
          value={type}
          onChange={(v) => { setType(v); setCategoryId(null); }}
        />
        <Input label="Name" value={title} onChangeText={setTitle} placeholder="Rent, Netflix, internet..." autoCapitalize="sentences" variant="surface" style={styles.field} />
        <Input label="Amount" value={amount} onChangeText={setAmount} placeholder="0" keyboardType="decimal-pad" variant="surface" style={styles.field} />

        <Text style={[TEXT_STYLES.label, styles.heading]}>Category</Text>
        <View style={styles.wrap}>
          {cats.map((c) => (
            <Chip key={c.id} label={c.name} icon={c.icon} color={c.color} size="sm" selected={categoryId === c.id} onPress={() => setCategoryId(categoryId === c.id ? null : c.id)} />
          ))}
        </View>

        <Text style={[TEXT_STYLES.label, styles.heading]}>Repeats</Text>
        <View style={styles.wrap}>
          {FREQUENCIES.map((f) => (
            <Chip key={f.value} label={f.label} size="sm" selected={frequency === f.value} onPress={() => setFrequency(f.value)} />
          ))}
        </View>

        <Text style={[TEXT_STYLES.label, styles.heading]}>Next due</Text>
        <Pressable onPress={() => setShowDate(true)} style={styles.dateBtn} accessibilityRole="button" accessibilityLabel="Change next due date">
          <Text style={styles.dateText}>{fmt(dueDate, 'EEE, MMM d, yyyy')}</Text>
        </Pressable>
        {showDate ? (
          <DateTimePicker
            value={dueDate}
            mode="date"
            display={Platform.OS === 'ios' ? 'inline' : 'default'}
            onChange={(e, d) => {
              if (Platform.OS === 'android') setShowDate(false);
              if (e?.type === 'dismissed' || !d) return;
              setDueDate(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9, 0, 0));
            }}
          />
        ) : null}

        <Text style={[TEXT_STYLES.label, styles.heading]}>Remind me</Text>
        <View style={styles.wrap}>
          {REMIND_OPTIONS.map((o) => (
            <Chip key={String(o.value)} label={o.label} size="sm" selected={remind === o.value} onPress={() => setRemind(o.value)} />
          ))}
        </View>

        <View style={styles.toggleRow}>
          <View style={{ flex: 1, paddingRight: SPACING.md }}>
            <Text style={styles.toggleTitle}>{autoPost ? 'Post automatically' : 'Remind only'}</Text>
            <Text style={styles.toggleSub}>
              {autoPost
                ? 'A transaction is added by itself on the due date.'
                : 'Nothing is added until you tap Pay now. Good for bills that change each month.'}
            </Text>
          </View>
          <Toggle value={autoPost} onChange={setAutoPost} />
        </View>

        {editing ? (
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleTitle}>{active ? 'Active' : 'Paused'}</Text>
            </View>
            <Toggle value={active} onChange={setActive} />
          </View>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button title={editing ? 'Save changes' : 'Add bill'} onPress={save} loading={saving} style={{ marginTop: SPACING.lg }} />
        {editing ? <Button title="Delete" variant="danger" onPress={confirmDelete} style={{ marginTop: SPACING.sm }} /> : null}
      </ScrollView>
    </Sheet>
  );
};

const styles = themedStyles(() => ({
  field: { marginTop: SPACING.md },
  heading: { marginTop: SPACING.lg, marginBottom: SPACING.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  dateBtn: { backgroundColor: COLORS.surface, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md },
  dateText: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', marginTop: SPACING.lg },
  toggleTitle: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15 },
  toggleSub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2, lineHeight: 17 },
  error: { color: COLORS.danger, fontFamily: FONT.medium, fontSize: 13, marginTop: SPACING.md },
}));

export default BillEditor;
