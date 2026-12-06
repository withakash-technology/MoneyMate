import { Alert } from '../lib/alert';
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, FONT, RADIUS, SPACING, themedStyles } from '../constants/theme';
import GradientBackground from '../components/GradientBackground';
import Button from '../components/ui/Button';
import Chip from '../components/ui/Chip';
import { useToast } from '../components/ui/Toast';
import { useData, useFeature } from '../context/data/DataProvider';
import { formatAmount } from '../utils/currency';
import { fmt } from '../utils/date';
import { logError } from '../lib/log';

const WALLET_LABEL = { bkash: 'bKash', nagad: 'Nagad', rocket: 'Rocket', bank: 'Bank' };

const describeKind = (s) => {
  if (s.kind === 'transfer') return s.direction === 'in' ? 'Cash in (transfer)' : 'Cash out (transfer)';
  return s.kind === 'income' ? 'Income' : 'Expense';
};

// Suggested transactions found in SMS. Nothing is saved until Approve.
export default function SmsReview() {
  const router = useRouter();
  const { show } = useToast();
  const { data, api } = useFeature('sms');
  const { categories, settings } = useData();
  const pending = data?.pending || [];
  const [edits, setEdits] = useState({});
  const [busy, setBusy] = useState(false);
  const currency = settings?.currency || 'BDT';

  const catsByType = useMemo(() => ({
    expense: categories.filter((c) => c.type === 'expense'),
    income: categories.filter((c) => c.type === 'income'),
  }), [categories]);

  const patch = (id, p) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...p } }));

  const run = async (fn, okMsg) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      if (okMsg) show(okMsg, { variant: 'success' });
    } catch (e) {
      logError('sms-review', e);
      show('Something went wrong', { variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const approve = (s) => run(() => api.approve(s.id, {
    categoryId: edits[s.id]?.categoryId,
    title: edits[s.id]?.title?.trim() || undefined,
  }), 'Added');

  const approveAll = () => {
    Alert.alert(
      `Add all ${pending.length}?`,
      'Each one is saved with the category shown. You can edit it later.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Add all', onPress: () => run(() => api.approveAll(), 'All added') },
      ]
    );
  };

  const skipAll = () => {
    Alert.alert(`Skip all ${pending.length}?`, 'They will not be suggested again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Skip all', style: 'destructive', onPress: () => run(() => api.dismissAll()) },
    ]);
  };

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={24} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={styles.title}>Found in your messages</Text>
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          {pending.length === 0 ? (
            <Text style={styles.empty}>Nothing to review.</Text>
          ) : (
            <Text style={styles.lead}>Nothing is added until you approve it.</Text>
          )}
          {pending.map((s) => {
            const e = edits[s.id] || {};
            const cats = catsByType[s.kind === 'income' ? 'income' : 'expense'];
            const selectedCat = e.categoryId || s.category_hint;
            const sign = s.kind === 'income' ? '+' : s.kind === 'expense' ? '-' : '';
            return (
              <View key={s.id} style={styles.card}>
                <View style={styles.top}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.meta}>{WALLET_LABEL[s.wallet_kind] || s.wallet_kind} · {describeKind(s)} · {fmt(s.date, 'MMM d, h:mm a')}</Text>
                    {s.counterparty ? <Text style={styles.party}>{s.counterparty}</Text> : null}
                  </View>
                  <Text style={[styles.amount, s.kind === 'income' && { color: COLORS.success }]}>
                    {sign}{formatAmount(s.amount_minor / 100, currency)}
                  </Text>
                </View>
                {s.fee_minor > 0 ? <Text style={styles.meta}>Fee {formatAmount(s.fee_minor / 100, currency)} (saved as a separate charge)</Text> : null}
                <TextInput
                  value={e.title ?? s.title}
                  onChangeText={(t) => patch(s.id, { title: t })}
                  placeholder="Title"
                  placeholderTextColor={COLORS.textMuted}
                  style={styles.input}
                  accessibilityLabel="Title"
                />
                {s.kind !== 'transfer' ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: SPACING.sm }}>
                    {cats.map((c) => (
                      <View key={c.id} style={{ marginRight: SPACING.sm }}>
                        <Chip size="sm" label={c.name} icon={c.icon} color={c.color} selected={selectedCat === c.id} onPress={() => patch(s.id, { categoryId: c.id })} />
                      </View>
                    ))}
                  </ScrollView>
                ) : null}
                <View style={styles.row}>
                  <Button title="Approve" size="sm" fullWidth={false} disabled={busy} onPress={() => approve(s)} style={{ marginRight: SPACING.sm }} />
                  <Button title="Skip" size="sm" variant="outline" fullWidth={false} disabled={busy} onPress={() => run(() => api.dismiss(s.id))} />
                </View>
              </View>
            );
          })}
          {pending.length > 1 ? (
            <View style={styles.row}>
              <Button title="Approve all" size="sm" fullWidth={false} disabled={busy} onPress={approveAll} style={{ marginRight: SPACING.sm }} />
              <Button title="Skip all" size="sm" variant="outline" fullWidth={false} disabled={busy} onPress={skipAll} />
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </GradientBackground>
  );
}

const styles = themedStyles(() => ({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.xl, paddingVertical: SPACING.md },
  title: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 20, marginLeft: SPACING.sm },
  body: { padding: SPACING.xl, paddingBottom: 48 },
  lead: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14, marginBottom: SPACING.lg },
  empty: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14, textAlign: 'center', marginTop: SPACING.xxl },
  card: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.lg, marginBottom: SPACING.md },
  top: { flexDirection: 'row', alignItems: 'flex-start' },
  meta: { color: COLORS.textMuted, fontFamily: FONT.regular, fontSize: 12 },
  party: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15, marginTop: 2 },
  amount: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 17 },
  input: {
    marginTop: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: 10, borderRadius: RADIUS.md,
    borderWidth: 1, borderColor: COLORS.border, color: COLORS.textPrimary, fontFamily: FONT.regular, fontSize: 14,
  },
  row: { flexDirection: 'row', marginTop: SPACING.md },
}));
