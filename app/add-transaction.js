import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import Animated, { FadeIn } from 'react-native-reanimated';
import { COLORS, FONT, RADIUS, SHADOWS, SPACING, TEXT_STYLES, themedStyles } from '../constants/theme';
import GradientBackground from '../components/GradientBackground';
import Button from '../components/ui/Button';
import Chip from '../components/ui/Chip';
import SegmentedControl from '../components/ui/SegmentedControl';
import Toggle from '../components/ui/Toggle';
import Input from '../components/ui/Input';
import CategoryIcon from '../components/ui/CategoryIcon';
import { useData } from '../context/data/DataProvider';
import { useToast } from '../components/ui/Toast';
import { hSuccess, hError, hSelection } from '../utils/haptics';
import { logError } from '../lib/log';
import { fmtRelative, advanceRecurring } from '../utils/date';
import { getCurrencySymbol } from '../utils/currency';
import { parseAmountInput, toInputText } from '../lib/money';

export default function AddTransaction() {
  const router = useRouter();
  const { id, type: typeParam } = useLocalSearchParams();
  const isEdit = !!id;
  const {
    categories,
    settings,
    addTransaction,
    updateTransaction,
    addRecurring,
    transactions,
    activeProfile,
  } = useData();
  const { show } = useToast();

  // Expense-tracking-only profiles never log income — the segmented
  // control is hidden and the type is locked to 'expense' below.
  const expenseOnly = activeProfile?.mode === 'expense_only';
  const existing = useMemo(() => transactions.find((t) => t.id === id), [transactions, id]);
  const [type, setType] = useState(expenseOnly ? 'expense' : (existing?.type || (typeParam === 'income' ? 'income' : 'expense')));
  const [amount, setAmount] = useState(existing ? toInputText(existing.amount_minor) : '');
  const [title_, setTitle] = useState(existing?.title || '');
  const [note, setNote] = useState(existing?.note || '');
  const [categoryId, setCategoryId] = useState(existing?.category_id || null);
  const [date, setDate] = useState(existing ? new Date(existing.created_at || existing.date) : new Date());
  const [showDate, setShowDate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recurring, setRecurring] = useState(false);
  const [frequency, setFrequency] = useState('monthly');

  const filteredCats = useMemo(
    () => categories.filter((c) => c.type === type),
    [categories, type]
  );

  useEffect(() => {
    if (filteredCats.length > 0 && !filteredCats.find((c) => c.id === categoryId)) {
      setCategoryId(filteredCats[0].id);
    }
  }, [filteredCats]);

  const close = () => router.back();

  const onSave = async () => {
    if (saving) return; // a second tap while the first save runs would duplicate the transaction
    // Exact integer minor units; null for anything but a plain amount with at most 2 decimals.
    const amt = parseAmountInput(amount);
    if (!amt || amt <= 0) {
      hError();
      show('Enter a valid amount', { variant: 'error' });
      return;
    }
    setSaving(true);
    try {
      if (isEdit) {
        await updateTransaction(id, {
          type,
          amount_minor: amt,
          title: title_,
          note,
          category_id: categoryId,
          created_at: date.toISOString(),
        });
        hSuccess();
        show('Transaction updated', { variant: 'success' });
      } else {
        await addTransaction({
          type,
          amount_minor: amt,
          title: title_,
          note,
          category_id: categoryId,
          created_at: date.toISOString(),
        });
        if (recurring) {
          await addRecurring({
            type,
            amount_minor: amt,
            title: title_,
            note,
            category_id: categoryId,
            frequency,
            start_date: date.toISOString(),
            next_due_date: advanceRecurring(date, frequency, date.getDate()).toISOString(),
            is_active: true,
          });
        }
        hSuccess();
        show(type === 'income' ? 'Income added' : 'Expense added', { variant: 'success' });
      }
      close();
    } catch (e) {
      logError('add-transaction.save', e);
      hError();
      show('Could not save transaction', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const accent = type === 'income' ? COLORS.income : COLORS.primary;
  const title = isEdit ? 'Edit transaction' : type === 'income' ? 'New income' : 'New expense';

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <View style={styles.headerRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={10} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={COLORS.textPrimary} />
            </Pressable>
            <Text style={[TEXT_STYLES.h2, { flex: 1, textAlign: 'center' }]}>{title}</Text>
            <View style={{ width: 44 }} />
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: SPACING.xl }} showsVerticalScrollIndicator={false}>
            <View style={styles.body}>
              {expenseOnly ? null : (
                <SegmentedControl
                  options={[
                    { value: 'expense', label: 'Expense' },
                    { value: 'income', label: 'Income' },
                  ]}
                  value={type}
                  onChange={(v) => { hSelection(); setType(v); }}
                  accent={type === 'income' ? COLORS.income : COLORS.expense}
                />
              )}

              {/* Amount: the only thing that matters first */}
              <View style={styles.amountWrap}>
                <Text style={[styles.amountPrefix, { color: accent }]}>{getCurrencySymbol(settings.currency)}</Text>
                <TextInput
                  accessibilityLabel="Amount"
                  value={amount}
                  onChangeText={(v) => setAmount(v.replace(/[^0-9.]/g, ''))}
                  placeholder="0"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="decimal-pad"
                  style={styles.amountInput}
                  selectionColor={accent}
                  maxLength={10}
                  autoFocus={!isEdit}
                />
              </View>

              <Text style={styles.sectionLabel}>Category</Text>
              <View style={styles.catGrid}>
                {filteredCats.map((c) => {
                  const active = categoryId === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={c.name}
                      onPress={() => { hSelection(); setCategoryId(c.id); }}
                      style={[styles.catTile, active && { borderColor: c.color, backgroundColor: `${c.color}1A` }]}
                    >
                      <CategoryIcon name={c.icon} color={c.color} size={44} solid={active} />
                      <Text style={[styles.catName, active && { color: COLORS.textPrimary, fontFamily: FONT.semibold }]} numberOfLines={1}>
                        {c.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.card}>
                <Input
                  label="Title"
                  value={title_}
                  onChangeText={setTitle}
                  placeholder="What was this for?"
                  variant="underline"
                  autoCapitalize="sentences"
                />
                <Input
                  label="Note (optional)"
                  value={note}
                  onChangeText={setNote}
                  placeholder="Additional details"
                  variant="underline"
                  multiline
                  autoCapitalize="sentences"
                />
              </View>

              <View style={styles.card}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Date, ${fmtRelative(date)}`} style={styles.row} onPress={() => setShowDate(true)}>
                  <CategoryIcon name="calendar-outline" color={COLORS.primary} size={36} />
                  <Text style={styles.rowLabel}>Date</Text>
                  <Text style={styles.rowValue}>{fmtRelative(date)}</Text>
                  <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
                </Pressable>

                {!isEdit ? (
                  <View style={[styles.row, styles.rowDivider]}>
                    <CategoryIcon name="repeat-outline" color={COLORS.accent} size={36} />
                    <Text style={styles.rowLabel}>Make recurring</Text>
                    <Toggle value={recurring} onChange={setRecurring} />
                  </View>
                ) : null}
              </View>

              {recurring && !isEdit ? (
                <Animated.View entering={FadeIn} style={{ marginTop: SPACING.md }}>
                  <SegmentedControl
                    options={[
                      { value: 'daily', label: 'Daily' },
                      { value: 'weekly', label: 'Weekly' },
                      { value: 'monthly', label: 'Monthly' },
                    ]}
                    value={frequency}
                    onChange={setFrequency}
                  />
                </Animated.View>
              ) : null}
            </View>
          </ScrollView>

          {/* Pinned so the primary action never scrolls away */}
          <View style={styles.footer}>
            <Button title={isEdit ? 'Save changes' : 'Save'} onPress={onSave} loading={saving} disabled={saving} />
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>

      {showDate ? (
        Platform.OS === 'ios' ? (
          <Modal transparent animationType="fade" visible onRequestClose={() => setShowDate(false)}>
            <Pressable style={modalStyles.backdrop} onPress={() => setShowDate(false)} />
            <View style={modalStyles.iosWrap}>
              <DateTimePicker
                value={date}
                mode="date"
                display="spinner"
                onChange={(_, d) => d && setDate(mergeDateKeepTime(d, date))}
                themeVariant="dark"
                textColor={COLORS.textPrimary}
              />
              <Button title="Done" onPress={() => setShowDate(false)} style={{ margin: SPACING.lg }} />
            </View>
          </Modal>
        ) : (
          <DateTimePicker
            value={date}
            mode="date"
            display="default"
            onChange={(event, d) => {
              setShowDate(false);
              if (event.type === 'set' && d) setDate(mergeDateKeepTime(d, date));
            }}
          />
        )
      ) : null}
    </GradientBackground>
  );
}

// Date-only pickers return midnight for the picked day, which then renders as
// "12:00 AM" in transaction rows. Keep the time-of-day from the previous value.
const mergeDateKeepTime = (picked, previous) => {
  const merged = new Date(picked);
  const src = previous instanceof Date ? previous : new Date();
  merged.setHours(src.getHours(), src.getMinutes(), src.getSeconds(), src.getMilliseconds());
  return merged;
};

const styles = themedStyles(() => ({
  headerRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.xl, paddingTop: SPACING.md, paddingBottom: SPACING.sm },
  closeBtn: {
    width: 44, height: 44, borderRadius: 16, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border,
    alignItems: 'center', justifyContent: 'center',
  },
  body: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.sm },
  amountWrap: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', marginTop: SPACING.xxl, marginBottom: SPACING.xl },
  amountPrefix: { fontFamily: FONT.semibold, fontSize: 32, marginRight: SPACING.sm },
  amountInput: {
    color: COLORS.textPrimary, fontFamily: FONT.bold, fontSize: 60, letterSpacing: -2.5, minWidth: 80, textAlign: 'left', padding: 0,
    // react-native-web: no focus ring, and don't stretch across the row
    ...Platform.select({ web: { outlineStyle: 'none', width: 220 } }),
  },
  sectionLabel: { color: COLORS.textSecondary, fontFamily: FONT.semibold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: SPACING.md },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginBottom: SPACING.xl },
  catTile: {
    width: '23.2%', alignItems: 'center', paddingVertical: SPACING.md, paddingHorizontal: 4,
    borderRadius: 20, borderWidth: 1.5, borderColor: COLORS.border, backgroundColor: COLORS.surface, minHeight: 92,
  },
  catName: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 11.5, marginTop: 8 },
  card: { backgroundColor: COLORS.surface, borderRadius: 24, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, marginBottom: SPACING.md },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 60 },
  rowDivider: { borderTopWidth: 1, borderTopColor: COLORS.border },
  rowLabel: { flex: 1, color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15, marginLeft: SPACING.md },
  rowValue: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 14, marginRight: 6 },
  footer: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.sm, paddingBottom: SPACING.md },
}));

const modalStyles = themedStyles(() => ({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: COLORS.overlay },
  iosWrap: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    backgroundColor: COLORS.surfaceElevated,
    borderTopLeftRadius: RADIUS.xxl,
    borderTopRightRadius: RADIUS.xxl,
    paddingTop: SPACING.lg,
  },
}));
