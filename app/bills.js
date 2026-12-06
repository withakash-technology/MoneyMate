import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, FONT, SPACING, TEXT_STYLES, themedStyles } from '../constants/theme';
import GradientBackground from '../components/GradientBackground';
import Button from '../components/ui/Button';
import BillRow from '../components/bills/BillRow';
import BillEditor from '../components/bills/BillEditor';
import { sortBills } from '../components/bills/billUtils';
import { useToast } from '../components/ui/Toast';
import { useData } from '../context/data/DataProvider';
import { nextDueAfter } from '../lib/recurring';
import { toInputText } from '../lib/money';
import { logError } from '../lib/log';

// A Pay now tap remembered across the trip to the add-transaction form, so
// the bill moves to its next date once that transaction really was saved.
let pendingPay = null;

export default function Bills() {
  const router = useRouter();
  const { show } = useToast();
  const { recurring, categories, settings, transactions, addRecurring, updateRecurring, deleteRecurring } = useData();
  const [editing, setEditing] = useState(null);
  const [sheet, setSheet] = useState(false);
  const bills = useMemo(() => sortBills(recurring), [recurring]);
  const latest = useRef({ recurring, transactions });
  latest.current = { recurring, transactions };

  // Back from the form: if the bill was paid there, move it forward. Only if
  // it still sits on the due date we captured, so it can never skip twice.
  useFocusEffect(
    useCallback(() => {
      const p = pendingPay;
      if (!p) return;
      pendingPay = null;
      const { recurring: rules, transactions: txs } = latest.current;
      const rule = rules.find((r) => r.id === p.id);
      if (!rule || rule.next_due_date !== p.due) return;
      const paid = txs.some((t) => t.recurring_id === p.id && t.updated_at >= p.at);
      if (!paid) return;
      updateRecurring(p.id, { next_due_date: nextDueAfter(rule).toISOString() })
        .catch((e) => logError('bills.advanceAfterPay', e));
    }, [updateRecurring])
  );

  const openAdd = () => { setEditing(null); setSheet(true); };
  const openEdit = (b) => { setEditing(b); setSheet(true); };

  const onSave = async (fields) => {
    try {
      if (editing) {
        await updateRecurring(editing.id, fields);
        show('Bill updated', { variant: 'success' });
      } else {
        await addRecurring(fields);
        show('Bill added', { variant: 'success' });
      }
      setSheet(false);
    } catch (e) {
      logError('bills.save', e);
      show('Could not save the bill', { variant: 'error' });
    }
  };

  const onDelete = async (b) => {
    try {
      await deleteRecurring(b.id);
      setSheet(false);
      show('Bill deleted');
    } catch (e) {
      logError('bills.delete', e);
      show('Could not delete the bill', { variant: 'error' });
    }
  };

  const onPay = (b) => {
    pendingPay = { id: b.id, due: b.next_due_date, at: new Date().toISOString() };
    router.push({
      pathname: '/add-transaction',
      params: {
        type: b.type,
        amount: toInputText(b.amount_minor),
        title: b.title || '',
        ...(b.category_id ? { category_id: b.category_id } : {}),
        recurring_id: b.id,
      },
    });
  };

  const onSkip = async (b) => {
    try {
      await updateRecurring(b.id, { next_due_date: nextDueAfter(b).toISOString() });
      show('Skipped to the next due date');
    } catch (e) {
      logError('bills.skip', e);
      show('Could not skip', { variant: 'error' });
    }
  };

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={[TEXT_STYLES.h2, { flex: 1, marginLeft: SPACING.sm }]}>Bills & subscriptions</Text>
          <Pressable onPress={openAdd} hitSlop={12} accessibilityLabel="Add bill">
            <Ionicons name="add-circle" size={30} color={COLORS.primary} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: SPACING.xl, paddingBottom: SPACING.huge }}>
          {bills.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="receipt-outline" size={44} color={COLORS.textMuted} />
              <Text style={styles.emptyTitle}>No bills yet</Text>
              <Text style={styles.emptySub}>Add rent, subscriptions or anything that repeats, and get reminded before it is due.</Text>
              <Button title="Add a bill" onPress={openAdd} fullWidth={false} style={{ marginTop: SPACING.lg }} />
            </View>
          ) : (
            bills.map((b) => (
              <BillRow
                key={b.id}
                bill={b}
                category={categories.find((c) => c.id === b.category_id)}
                currency={settings.currency}
                onPress={() => openEdit(b)}
                onPay={() => onPay(b)}
                onSkip={() => onSkip(b)}
              />
            ))
          )}
        </ScrollView>
        <BillEditor
          visible={sheet}
          bill={editing}
          categories={categories}
          onClose={() => setSheet(false)}
          onSave={onSave}
          onDelete={onDelete}
        />
      </SafeAreaView>
    </GradientBackground>
  );
}

const styles = themedStyles(() => ({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md },
  empty: { alignItems: 'center', paddingTop: SPACING.huge },
  emptyTitle: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 18, marginTop: SPACING.md },
  emptySub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14, textAlign: 'center', marginTop: SPACING.xs, lineHeight: 20 },
}));
