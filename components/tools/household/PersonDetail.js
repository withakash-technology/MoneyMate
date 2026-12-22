import React, { useRef, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ToolScreen, Group, ItemRow, FormSheet, DateField } from '../ToolKit';
import PersonForm, { formToPerson, personToForm } from './PersonForm';
import AbsenceCalendar from './AbsenceCalendar';
import Button from '../../ui/Button';
import Input from '../../ui/Input';
import { useToast } from '../../ui/Toast';
import { useData } from '../../../context/data/DataProvider';
import { useTool } from '../../../lib/tools/useTool';
import {
  ABSENCE_KIND, ADVANCE_KIND, PAYMENT_KIND, PERSON_KIND, defaultMonth, monthSummary, payDateFor, roleOf,
} from '../../../lib/tools/household';
import { monthDate, shiftMonth } from '../../../lib/tools/bills-vault';
import { expenseParams, formatMinor, optionalAmount } from '../../../lib/tools/bazar';
import { Alert } from '../../../lib/alert';
import { logError } from '../../../lib/log';
import { toInputText } from '../../../lib/money';
import { fmt } from '../../../utils/date';
import { COLORS, FONT, SPACING, themedStyles } from '../../../constants/theme';

const Line = ({ label, value, strong }) => (
  <View style={styles.line}>
    <Text style={[styles.lineLabel, strong && styles.strong]}>{label}</Text>
    <Text style={[styles.lineValue, strong && styles.strongValue]}>{value}</Text>
  </View>
);

const PersonDetail = ({ person }) => {
  const router = useRouter();
  const { show } = useToast();
  const { settings } = useData();
  const currency = settings?.currency;
  const people = useTool(PERSON_KIND);
  const absences = useTool(ABSENCE_KIND);
  const advances = useTool(ADVANCE_KIND);
  const payments = useTool(PAYMENT_KIND);
  const [picked, setPicked] = useState(null);
  const [advance, setAdvance] = useState(null);
  const [form, setForm] = useState(null);
  const busy = useRef(false);
  const saving = useRef(new Set());

  const month = picked || defaultMonth(person, payments.items);
  const s = monthSummary({ person, month, absences: absences.items, advances: advances.items, payments: payments.items });
  const paid = !!s.payment;
  const monthName = fmt(monthDate(month), 'MMMM');
  const money = (m) => formatMinor(m, currency);
  const openExpense = (amount, title) => router.push({ pathname: '/add-transaction', params: expenseParams(amount, title) });

  // One write at a time, so a double tap cannot record a thing twice.
  const once = async (work) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await work();
    } catch (e) {
      logError('household.write', e);
      show('Could not save', { variant: 'error' });
    } finally {
      busy.current = false;
    }
  };

  // Guarded per day, so marking several days quickly never drops a tap.
  const toggleAbsent = async (date, on) => {
    if (saving.current.has(date)) return;
    saving.current.add(date);
    try {
      if (!on) {
        await absences.add({ data: { person_id: person.id, date } });
      } else {
        for (const a of absences.items.filter((x) => x.data.person_id === person.id && x.data.date === date)) {
          await absences.remove(a.id);
        }
      }
    } catch (e) {
      logError('household.absence', e);
      show('Could not save', { variant: 'error' });
    } finally {
      saving.current.delete(date);
    }
  };

  const saveAdvance = async () => {
    const amount = optionalAmount(advance.amount);
    if (!amount.ok || !(amount.minor > 0)) throw new Error('Enter the amount');
    const data = { person_id: person.id, month: advance.month, amount_minor: amount.minor, date: advance.date.toISOString() };
    if (advance.id) {
      await advances.update(advance.id, { data });
      return;
    }
    await advances.add({ data });
    // Asked after the sheet has closed, so the two do not sit on top of each other.
    setTimeout(() => Alert.alert('Advance saved', 'Also add it to your expenses?', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Add expense', onPress: () => openExpense(amount.minor, `Advance: ${person.title}`) },
    ]), 300);
  };

  const pay = () => once(async () => {
    const amount = s.payable;
    setPicked(month); // stay on this month so it shows as paid
    await payments.add({ data: { person_id: person.id, month, amount_minor: amount, paid_at: new Date().toISOString() } });
    if (amount > 0) openExpense(amount, `Salary: ${person.title}`);
    else show(`${monthName} marked paid`, { variant: 'success' });
  });

  const undoPayment = () => Alert.alert(
    `Mark ${monthName} unpaid?`,
    'Any expense you added stays in your transactions. Delete it there if needed.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Mark unpaid',
        style: 'destructive',
        onPress: () => once(async () => {
          for (const p of payments.items.filter((x) => x.data.person_id === person.id && x.data.month === month)) {
            await payments.remove(p.id);
          }
        }),
      },
    ],
  );

  const removePerson = async () => {
    for (const store of [absences, advances, payments]) {
      for (const r of store.items.filter((x) => x.data.person_id === person.id)) await store.remove(r.id);
    }
    await people.remove(person.id);
    router.back();
  };

  const editButton = (
    <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${person.title}`} onPress={() => setForm(personToForm(person))} style={styles.headerButton}>
      <Ionicons name="create-outline" size={22} color={COLORS.textPrimary} />
    </Pressable>
  );

  return (
    <ToolScreen
      title={person.title}
      right={editButton}
      footer={paid ? null : <Button title={s.payable > 0 ? `Pay salary ${money(s.payable)}` : 'Mark month paid'} onPress={pay} />}
    >
      <View style={styles.monthRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => setPicked(shiftMonth(month, -1))} style={styles.headerButton}>
          <Ionicons name="chevron-back" size={20} color={COLORS.textPrimary} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={styles.monthTitle}>{fmt(monthDate(month), 'MMMM yyyy')}</Text>
          <Text style={styles.sub}>{roleOf(person.data.role).label}, pay day {fmt(payDateFor(month, person.data.pay_day), 'd MMM')}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => setPicked(shiftMonth(month, 1))} style={styles.headerButton}>
          <Ionicons name="chevron-forward" size={20} color={COLORS.textPrimary} />
        </Pressable>
      </View>

      <Group padded>
        <Line label="Salary" value={money(s.salary)} />
        {person.data.deduct_absence && s.absentCount ? <Line label={`Absent ${s.absentCount} ${s.absentCount === 1 ? 'day' : 'days'}`} value={`-${money(s.deduction)}`} /> : null}
        {s.advanceTotal ? <Line label="Advance" value={`-${money(s.advanceTotal)}`} /> : null}
        <Line label="To pay" value={money(s.payable)} strong />
        {s.excess ? <Text style={styles.warn}>Advance is {money(s.excess)} more than what is owed.</Text> : null}
        {paid ? (
          <>
            <Text style={styles.paid}>Paid {money(s.payment.data.amount_minor)} on {fmt(s.payment.data.paid_at, 'd MMM')}</Text>
            <Pressable accessibilityRole="button" onPress={undoPayment} style={styles.link}>
              <Text style={styles.linkText}>Mark {monthName} unpaid</Text>
            </Pressable>
          </>
        ) : null}
      </Group>

      <Group title="Advances">
        {s.advances.map((a) => (
          <ItemRow
            key={a.id}
            title={fmt(a.data.date, 'd MMM yyyy')}
            value={money(a.data.amount_minor)}
            onPress={paid ? undefined : () => setAdvance({ id: a.id, month, amount: toInputText(a.data.amount_minor), date: new Date(a.data.date) })}
          />
        ))}
        {paid ? (
          s.advances.length ? null : <Text style={styles.none}>No advance this month</Text>
        ) : (
          <Pressable accessibilityRole="button" onPress={() => setAdvance({ id: null, month, amount: '', date: new Date() })} style={styles.addRow}>
            <Text style={styles.addText}>Add advance</Text>
          </Pressable>
        )}
      </Group>

      <Group title={`Absent days (${s.absentCount})`}>
        <AbsenceCalendar month={month} absent={s.absentDates} onToggle={toggleAbsent} disabled={paid} />
        <Text style={styles.hint}>
          {paid ? 'This month is paid.' : person.data.deduct_absence ? 'Tap a day to mark absent. Pay is cut for these days.' : 'Tap a day to mark absent. Pay is not cut.'}
        </Text>
      </Group>

      <FormSheet
        visible={!!advance}
        title={`Advance from ${monthName} salary`}
        onClose={() => setAdvance(null)}
        onSubmit={saveAdvance}
        onDelete={advance?.id ? () => advances.remove(advance.id) : undefined}
      >
        <Input variant="surface" label="Amount" keyboardType="decimal-pad" value={advance?.amount || ''} onChangeText={(amount) => setAdvance((a) => ({ ...a, amount }))} />
        <DateField label="Given on" value={advance?.date} onChange={(date) => date && setAdvance((a) => ({ ...a, date }))} />
      </FormSheet>

      <FormSheet
        visible={!!form}
        title="Edit person"
        onClose={() => setForm(null)}
        onSubmit={() => people.update(person.id, formToPerson(form))}
        onDelete={removePerson}
        deleteMessage="Their attendance, advances and salary records are deleted too."
      >
        <PersonForm value={form} onChange={setForm} />
      </FormSheet>
    </ToolScreen>
  );
};

const styles = themedStyles(() => ({
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  monthRow: { flexDirection: 'row', alignItems: 'center', marginBottom: SPACING.md },
  monthTitle: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 16 },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
  line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: SPACING.xs },
  lineLabel: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14 },
  lineValue: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 14 },
  strong: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 16 },
  strongValue: { fontFamily: FONT.semibold, fontSize: 20 },
  warn: { color: COLORS.warning, fontFamily: FONT.medium, fontSize: 13, marginTop: SPACING.sm },
  paid: { color: COLORS.success, fontFamily: FONT.medium, fontSize: 14, marginTop: SPACING.sm },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13 },
  addRow: { minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  addText: { color: COLORS.primary, fontFamily: FONT.semibold, fontSize: 14 },
  none: { color: COLORS.textMuted, fontFamily: FONT.regular, fontSize: 13, padding: SPACING.lg },
  hint: { color: COLORS.textMuted, fontFamily: FONT.regular, fontSize: 12, paddingHorizontal: SPACING.lg, paddingBottom: SPACING.md },
}));

export default PersonDetail;
