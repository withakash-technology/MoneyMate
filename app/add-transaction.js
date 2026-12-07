import DateTimePicker from '../components/ui/DateTimePicker';
import { KAV_BEHAVIOR } from '../constants/keyboard';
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
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn } from 'react-native-reanimated';
import { COLORS, FONT, RADIUS, SHADOWS, SPACING, TEXT_STYLES, themedStyles } from '../constants/theme';
import GradientBackground from '../components/GradientBackground';
import Button from '../components/ui/Button';
import Chip from '../components/ui/Chip';
import SegmentedControl from '../components/ui/SegmentedControl';
import Toggle from '../components/ui/Toggle';
import Input from '../components/ui/Input';
import PersonSheet from '../components/debts/PersonSheet';
import CategoryIcon from '../components/ui/CategoryIcon';
import { useData, useFeature } from '../context/data/DataProvider';
import { useToast } from '../components/ui/Toast';
import { hSuccess, hError, hSelection } from '../utils/haptics';
import { logError } from '../lib/log';
import { fmtRelative, advanceRecurring } from '../utils/date';
import { getCurrencySymbol } from '../utils/currency';
import { parseAmountInput, toInputText, percentOf } from '../lib/money';
import { getJSON, setJSON } from '../lib/storage';

const FEES_CATEGORY_ID = '00000000-0000-0000-0001-000000000010';
const lastWalletKey = (profileId) => `@moneymate:last_wallet:${profileId || 'default'}`;
const TYPES = ['expense', 'income', 'transfer'];


export default function AddTransaction() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { id } = params;
  const str = (v) => (typeof v === 'string' && v ? v : undefined);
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
  const { data: walletData } = useFeature('wallets');
  const { data: debtsData, api: debtsApi } = useFeature('debts');
  const people = useMemo(() => debtsData?.people || [], [debtsData]);
  // Shared expense: the user paid the whole amount, one person owes their share.
  const [splitOn, setSplitOn] = useState(false);
  const [splitPersonId, setSplitPersonId] = useState(null);
  const [splitShare, setSplitShare] = useState('');
  const [addingPerson, setAddingPerson] = useState(false);
  // Route params prefill a NEW transaction (reminders, SMS and debts link here).
  const pre = existing || !params ? {} : params;
  const wantedType = existing?.type || str(pre.type);
  const initialType = TYPES.includes(wantedType) ? wantedType : 'expense';
  const preDate = str(pre.date) ? new Date(pre.date) : null;
  const [type, setType] = useState(expenseOnly && initialType === 'income' ? 'expense' : initialType);
  const [amount, setAmount] = useState(existing ? toInputText(existing.amount_minor) : (str(pre.amount) || '').replace(/[^0-9.]/g, ''));
  const [title_, setTitle] = useState(existing?.title || str(pre.title) || '');
  const [note, setNote] = useState(existing?.note || '');
  const [categoryId, setCategoryId] = useState(existing?.category_id || str(pre.category_id) || null);
  const [date, setDate] = useState(existing ? new Date(existing.created_at || existing.date) : (preDate && !Number.isNaN(preDate.getTime()) ? preDate : new Date()));
  const [walletId, setWalletId] = useState(existing?.wallet_id || str(pre.wallet_id) || null);
  const [toWalletId, setToWalletId] = useState(existing?.to_wallet_id || null);
  const [charge, setCharge] = useState('');
  const [chargeTouched, setChargeTouched] = useState(false);
  const [showDate, setShowDate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recurring, setRecurring] = useState(false);
  const [frequency, setFrequency] = useState('monthly');

  const catType = type === 'income' ? 'income' : 'expense';
  const filteredCats = useMemo(
    () => categories.filter((c) => c.type === catType),
    [categories, catType]
  );

  useEffect(() => {
    if (type === 'transfer') return;
    if (filteredCats.length > 0 && !filteredCats.find((c) => c.id === categoryId)) {
      setCategoryId(filteredCats[0].id);
    }
  }, [filteredCats, type]);

  // Wallets of the active profile (an archived one stays selectable only if already chosen).
  const wallets = useMemo(
    () => (walletData?.wallets || []).filter((w) => (!activeProfile?.id || w.profile_id === activeProfile.id) && (!w.is_archived || w.id === walletId || w.id === toWalletId)),
    [walletData, activeProfile?.id, walletId, toWalletId]
  );
  const defaultWallet = wallets.find((w) => w.is_default) || wallets[0];

  // Default the wallet to the last one used (per profile). New entries only.
  useEffect(() => {
    if (isEdit || walletId || !wallets.length) return undefined;
    let live = true;
    (async () => {
      const last = await getJSON(lastWalletKey(activeProfile?.id), null);
      if (!live) return;
      setWalletId(wallets.find((w) => w.id === last)?.id || defaultWallet?.id || null);
    })();
    return () => { live = false; };
  }, [wallets.length, activeProfile?.id]);

  // Transfers need two different wallets: pick a sensible "to" when entering transfer mode.
  useEffect(() => {
    if (type !== 'transfer' || !wallets.length) return;
    const from = walletId || defaultWallet?.id;
    if (!walletId && from) setWalletId(from);
    if (!toWalletId || toWalletId === from) setToWalletId(wallets.find((w) => w.id !== from)?.id || null);
  }, [type, wallets.length, walletId]);

  const fromWallet = wallets.find((w) => w.id === walletId);
  // Cash-out charge prefilled from the from-wallet's fee %, until the user edits it.
  useEffect(() => {
    if (type !== 'transfer' || isEdit || chargeTouched) return;
    const pct = fromWallet?.fee_pct;
    const amt = parseAmountInput(amount);
    if (!pct || !amt) { setCharge(''); return; }
    const fee = percentOf(amt, String(pct));
    setCharge(fee > 0 ? toInputText(fee) : '');
  }, [type, amount, fromWallet?.id, fromWallet?.fee_pct, chargeTouched, isEdit]);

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
    const transfer = type === 'transfer';
    if (transfer && (!walletId || !toWalletId || walletId === toWalletId)) {
      hError();
      show('Pick two different wallets', { variant: 'error' });
      return;
    }
    const chargeMinor = transfer && !isEdit && charge.trim() ? parseAmountInput(charge) : 0;
    if (chargeMinor == null) {
      hError();
      show('Enter a valid charge', { variant: 'error' });
      return;
    }
    const splitting = !isEdit && !transfer && type === 'expense' && splitOn;
    if (splitting && !splitPersonId) {
      hError();
      show('Choose who owes you', { variant: 'error' });
      return;
    }
    let shareMinor = 0;
    if (splitting) {
      shareMinor = parseAmountInput(splitShare) || 0;
      if (shareMinor <= 0 || shareMinor >= amt) {
        hError();
        show("Their share must be more than 0 and less than the total", { variant: 'error' });
        return;
      }
    }
    setSaving(true);
    try {
      if (isEdit) {
        await updateTransaction(id, {
          type,
          amount_minor: amt,
          title: title_,
          note,
          category_id: transfer ? null : categoryId,
          wallet_id: walletId,
          to_wallet_id: transfer ? toWalletId : null,
          created_at: date.toISOString(),
        });
        hSuccess();
        show('Transaction updated', { variant: 'success' });
      } else {
        await addTransaction({
          type,
          amount_minor: splitting ? amt - shareMinor : amt,
          title: title_,
          note,
          category_id: transfer ? null : categoryId,
          wallet_id: walletId,
          to_wallet_id: transfer ? toWalletId : null,
          recurring_id: str(params.recurring_id),
          created_at: date.toISOString(),
        });
        if (splitting) {
          // The wallet paid the full amount: this lent entry takes the share out
          // of the wallet and records that the person owes it back.
          await debtsApi.addEntry({
            personId: splitPersonId,
            kind: 'lent',
            amount_minor: shareMinor,
            walletId: walletId || defaultWallet?.id || null,
            note: title_ || 'Shared expense',
          });
        }
        if (transfer && chargeMinor > 0) {
          await addTransaction({
            type: 'expense',
            amount_minor: chargeMinor,
            title: 'Cash-out charge',
            category_id: FEES_CATEGORY_ID,
            wallet_id: walletId,
            created_at: date.toISOString(),
          });
        }
        if (recurring && !transfer) {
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
        show(transfer ? 'Transfer added' : type === 'income' ? 'Income added' : 'Expense added', { variant: 'success' });
      }
      if (walletId) setJSON(lastWalletKey(activeProfile?.id), walletId).catch((e) => logError('add-transaction.lastWallet', e));
      close();
    } catch (e) {
      logError('add-transaction.save', e);
      hError();
      show('Could not save transaction', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const accent = type === 'income' ? COLORS.income : type === 'transfer' ? COLORS.textSecondary : COLORS.primary;
  const title = isEdit ? 'Edit transaction' : type === 'income' ? 'New income' : type === 'transfer' ? 'New transfer' : 'New expense';
  const typeOptions = [
    { value: 'expense', label: 'Expense' },
    ...(expenseOnly ? [] : [{ value: 'income', label: 'Income' }]),
    ...(wallets.length > 1 || type === 'transfer' ? [{ value: 'transfer', label: 'Transfer' }] : []),
  ];
  const isTransfer = type === 'transfer';

  const renderWalletPicker = (label, value, onPick, exclude) => (
    <View style={{ marginBottom: SPACING.lg }}>
      <Text style={styles.sectionLabel}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: SPACING.sm }} keyboardShouldPersistTaps="handled">
        {wallets.filter((w) => w.id !== exclude).map((w) => (
          <Chip key={w.id} size="sm" label={w.name} icon={w.icon || 'wallet-outline'} selected={value === w.id} onPress={() => onPick(w.id)} />
        ))}
      </ScrollView>
    </View>
  );

  // Bottom card over a dimmed page. The strip above it closes the card.
  return (
    <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close"
        onPress={close}
        style={{ height: DIM_HEIGHT }}
      />
      <View style={modalCard}>
        <KeyboardAvoidingView behavior={KAV_BEHAVIOR} style={{ flex: 1 }}>
          <View style={{ alignItems: 'center', paddingTop: SPACING.md }}>
            <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: COLORS.handle }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.xl, paddingTop: SPACING.md, paddingBottom: SPACING.md }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={close}
              hitSlop={10}
              style={{ width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border }}
            >
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </Pressable>
            <Text style={{ flex: 1, textAlign: 'center', color: COLORS.textPrimary, fontFamily: FONT.bold, fontSize: 18 }}>{title}</Text>
            <View style={{ width: 36 }} />
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: SPACING.xl }} showsVerticalScrollIndicator={false}>
            <View style={styles.body}>
              {typeOptions.length > 1 ? (
                <SegmentedControl
                  options={typeOptions}
                  value={type}
                  onChange={(v) => { hSelection(); setType(v); }}
                  accent={type === 'income' ? COLORS.income : type === 'transfer' ? COLORS.textSecondary : COLORS.expense}
                />
              ) : null}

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

              {isTransfer ? (
                <>
                  {renderWalletPicker('From', walletId, (v) => { setWalletId(v); setChargeTouched(false); if (v === toWalletId) setToWalletId(null); })}
                  {renderWalletPicker('To', toWalletId, setToWalletId, walletId)}
                  {!isEdit ? (
                    <View style={styles.card}>
                      <Input
                        label="Charge (optional)"
                        value={charge}
                        onChangeText={(v) => { setChargeTouched(true); setCharge(v.replace(/[^0-9.]/g, '')); }}
                        placeholder="0"
                        keyboardType="decimal-pad"
                        variant="underline"
                        hint={fromWallet?.fee_pct ? `${fromWallet.fee_pct}% cash-out fee for ${fromWallet.name}. Saved as a separate expense.` : 'Saved as a separate expense.'}
                      />
                    </View>
                  ) : null}
                </>
              ) : wallets.length > 1 ? renderWalletPicker('Wallet', walletId, setWalletId) : null}

              {isTransfer ? null : <Text style={styles.sectionLabel}>Category</Text>}
              <View style={[styles.catGrid, isTransfer && { display: 'none' }]}>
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

                {!isEdit && !isTransfer && type === 'expense' ? (
                  <View style={[styles.row, styles.rowDivider]}>
                    <CategoryIcon name="people-outline" color={COLORS.primary} size={36} />
                    <Text style={styles.rowLabel}>Split with someone</Text>
                    <Toggle
                      value={splitOn}
                      onChange={(v) => { setSplitOn(v); if (v) setRecurring(false); else setSplitPersonId(null); }}
                    />
                  </View>
                ) : null}

                {!isEdit && !isTransfer ? (
                  <View style={[styles.row, styles.rowDivider]}>
                    <CategoryIcon name="repeat-outline" color={COLORS.accent} size={36} />
                    <Text style={styles.rowLabel}>Make recurring</Text>
                    <Toggle value={recurring} onChange={(v) => { setRecurring(v); if (v) { setSplitOn(false); setSplitPersonId(null); } }} />
                  </View>
                ) : null}
              </View>

              {splitOn && !isEdit && !isTransfer && type === 'expense' ? (
                <Animated.View entering={FadeIn} style={styles.card}>
                  <Text style={styles.splitLabel}>Who owes you a share</Text>
                  <View style={styles.personRow}>
                    {people.map((p) => {
                      const on = splitPersonId === p.id;
                      return (
                        <Pressable
                          key={p.id}
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                          onPress={() => setSplitPersonId(p.id)}
                          style={[styles.personChip, on && styles.personChipOn]}
                        >
                          <Text style={[styles.personText, on && styles.personTextOn]}>{p.name}</Text>
                        </Pressable>
                      );
                    })}
                    <Pressable accessibilityRole="button" onPress={() => setAddingPerson(true)} style={styles.personChip}>
                      <Text style={styles.personText}>+ New person</Text>
                    </Pressable>
                  </View>
                  {parseAmountInput(amount) > 0 ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setSplitShare(toInputText(Math.floor(parseAmountInput(amount) / 2)))}
                      hitSlop={8}
                    >
                      <Text style={styles.halfLink}>Split half and half</Text>
                    </Pressable>
                  ) : null}
                  <Input
                    label="Their share"
                    value={splitShare}
                    onChangeText={setSplitShare}
                    placeholder="0"
                    keyboardType="decimal-pad"
                    variant="underline"
                  />
                </Animated.View>
              ) : null}

              {recurring && !isEdit && !isTransfer ? (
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
      </View>

      {addingPerson ? (
        <PersonSheet
          visible
          onClose={() => setAddingPerson(false)}
          onSubmit={async (v) => { const p = await debtsApi.addPerson(v); setSplitPersonId(p.id); }}
        />
      ) : null}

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
    </View>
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

const DIM_HEIGHT = Math.round(Dimensions.get('window').height * 0.08);
const modalCard = {
  flex: 1,
  backgroundColor: '#1A1514',
  borderTopLeftRadius: 28,
  borderTopRightRadius: 28,
  borderWidth: 1,
  borderBottomWidth: 0,
  borderColor: 'rgba(255,232,228,0.09)',
  overflow: 'hidden',
};

const styles = themedStyles(() => ({
  card: {
    flex: 1,
    backgroundColor: COLORS.bgElevated,
    borderTopLeftRadius: RADIUS.xxl,
    borderTopRightRadius: RADIUS.xxl,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    ...SHADOWS.sheet,
  },
  closeBtn: {
    width: 36, height: 36, borderRadius: 12, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border,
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
  sectionLabel: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 14, marginBottom: SPACING.md },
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
  halfLink: { color: COLORS.primary, fontFamily: FONT.semibold, fontSize: 13, marginBottom: SPACING.md },
  splitLabel: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13, marginBottom: SPACING.sm },
  personRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginBottom: SPACING.md },
  personChip: {
    paddingHorizontal: SPACING.md, minHeight: 36, justifyContent: 'center', borderRadius: 999,
    borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surfaceElevated,
  },
  personChipOn: { borderColor: COLORS.tintBorder, backgroundColor: COLORS.tint },
  personText: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 14 },
  personTextOn: { color: COLORS.textPrimary, fontFamily: FONT.semibold },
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
