import { Alert } from '../../lib/alert';
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, Linking, Share } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, FONT, RADIUS, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import Button from '../../components/ui/Button';
import EntrySheet from '../../components/debts/EntrySheet';
import PersonSheet from '../../components/debts/PersonSheet';
import { useFeature, useData } from '../../context/data/DataProvider';
import { useToast } from '../../components/ui/Toast';
import { formatAmount } from '../../utils/currency';
import { fmt } from '../../utils/date';
import { hError, hSuccess } from '../../utils/haptics';
import { logError } from '../../lib/log';
import { KIND_LABELS, reminderMessage, whatsappUrl } from '../../lib/debts';

const ACTIONS = [
  { kind: 'lent', icon: 'arrow-up-circle-outline' },
  { kind: 'borrowed', icon: 'arrow-down-circle-outline' },
  { kind: 'got_back', icon: 'return-down-back-outline' },
  { kind: 'paid_back', icon: 'return-up-forward-outline' },
];

export default function PersonDebts() {
  const router = useRouter();
  const { personId } = useLocalSearchParams();
  const { data, api } = useFeature('debts');
  const { settings } = useData();
  const { show } = useToast();
  const [sheet, setSheet] = useState(null); // { kind, entry }
  const [editPerson, setEditPerson] = useState(false);
  const currency = settings?.currency;

  const person = useMemo(() => data?.people?.find((p) => p.id === personId), [data, personId]);
  const entries = useMemo(() => (data?.entries || []).filter((e) => e.person_id === personId), [data, personId]);
  const balance = data?.balances?.[personId] || 0;

  if (!person) {
    return (
      <GradientBackground>
        <SafeAreaView style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14 }}>Person not found</Text>
          <Pressable onPress={() => router.back()} style={{ marginTop: SPACING.md }} hitSlop={10}>
            <Text style={{ color: COLORS.primary, fontFamily: FONT.semibold, fontSize: 15 }}>Go back</Text>
          </Pressable>
        </SafeAreaView>
      </GradientBackground>
    );
  }

  const guard = async (fn, ok) => {
    try { await fn(); hSuccess(); if (ok) show(ok, { variant: 'success' }); } catch (e) { logError('debts.person', e); hError(); show('Something went wrong', { variant: 'error' }); }
  };

  const submitEntry = async (v) => {
    if (sheet?.entry) await api.updateEntry(sheet.entry.id, v);
    else await api.addEntry({ personId, ...v });
  };

  const onSettle = () => {
    if (!balance) return;
    Alert.alert('Settle up?', `Adds a ${balance > 0 ? KIND_LABELS.got_back : KIND_LABELS.paid_back} entry for ${formatAmount(Math.abs(balance) / 100, currency)}.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Settle', onPress: () => guard(() => api.settle(personId), 'Settled') },
    ]);
  };

  const onEntry = (e) => {
    Alert.alert(KIND_LABELS[e.kind], `${formatAmount(e.amount_minor / 100, currency)}${e.note ? `\n${e.note}` : ''}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Edit', onPress: () => setSheet({ kind: e.kind, entry: e }) },
      { text: 'Delete', style: 'destructive', onPress: () => guard(() => api.deleteEntry(e.id), 'Deleted') },
    ]);
  };

  const onDeletePerson = () => {
    Alert.alert(`Delete ${person.name}?`, 'This also deletes all their entries. It cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await guard(() => api.deletePerson(personId)); router.back(); } },
    ]);
  };

  const onRemind = async () => {
    const text = reminderMessage(person.name, balance);
    try {
      const url = whatsappUrl(person.phone, text);
      if (url && (await Linking.canOpenURL(url).catch(() => true))) { await Linking.openURL(url); return; }
    } catch (e) {
      logError('debts.whatsapp', e);
    }
    try { await Share.share({ message: text }); } catch (e) { logError('debts.share', e); }
  };

  const positive = balance > 0;
  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={styles.top}>
          <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} hitSlop={12} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={22} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={[TEXT_STYLES.h2, { flex: 1 }]} numberOfLines={1}>{person.name}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Edit person" onPress={() => setEditPerson(true)} hitSlop={12} style={styles.iconBtn}>
            <Ionicons name="create-outline" size={20} color={COLORS.textPrimary} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Delete person" onPress={onDeletePerson} hitSlop={12} style={styles.iconBtn}>
            <Ionicons name="trash-outline" size={20} color={COLORS.danger} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: 60 }}>
          <View style={styles.hero}>
            <Text style={styles.heroLabel}>{balance === 0 ? 'All settled' : positive ? 'Pabo (they owe you)' : 'Dibo (you owe them)'}</Text>
            <Text style={[styles.heroValue, { color: balance === 0 ? COLORS.textPrimary : positive ? COLORS.income : COLORS.expense }]}>
              {formatAmount(Math.abs(balance) / 100, currency)}
            </Text>
            {person.phone ? <Text style={styles.heroLabel}>{person.phone}</Text> : null}
          </View>

          <View style={styles.actions}>
            {ACTIONS.map((a) => (
              <Pressable
                key={a.kind}
                accessibilityRole="button"
                accessibilityLabel={KIND_LABELS[a.kind]}
                onPress={() => setSheet({ kind: a.kind, entry: null })}
                style={({ pressed }) => [styles.action, pressed && { opacity: 0.75 }]}
              >
                <Ionicons name={a.icon} size={22} color={COLORS.primary} />
                <Text style={styles.actionText}>{KIND_LABELS[a.kind]}</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.secondary}>
            {balance !== 0 ? <Button title="Settle" variant="outline" size="md" fullWidth={false} onPress={onSettle} style={{ flex: 1 }} /> : null}
            {balance > 0 ? (
              <Button title="Remind" size="md" fullWidth={false} onPress={onRemind} icon={<Ionicons name="logo-whatsapp" size={18} color={COLORS.textOnPrimary} />} style={{ flex: 1 }} />
            ) : null}
          </View>

          <Text style={styles.section}>History</Text>
          {entries.length === 0 ? (
            <Text style={[styles.hint, { paddingHorizontal: SPACING.xl }]}>No entries yet. Use the buttons above.</Text>
          ) : (
            <View style={styles.listCard}>
              {entries.map((e, i) => {
                const plus = e.kind === 'lent' || e.kind === 'paid_back';
                return (
                  <View key={e.id}>
                    <Pressable accessibilityRole="button" onPress={() => onEntry(e)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.kind}>{KIND_LABELS[e.kind]}</Text>
                        <Text style={styles.hint} numberOfLines={1}>
                          {fmt(e.entry_date)}{e.note ? ` · ${e.note}` : ''}{e.due_date ? ` · due ${fmt(e.due_date)}` : ''}
                        </Text>
                      </View>
                      <Text style={[styles.amt, { color: plus ? COLORS.income : COLORS.expense }]}>
                        {formatAmount(e.amount_minor / 100, currency)}
                      </Text>
                    </Pressable>
                    {i < entries.length - 1 ? <View style={styles.sep} /> : null}
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>

        <EntrySheet
          visible={!!sheet}
          kind={sheet?.kind}
          entry={sheet?.entry}
          onClose={() => setSheet(null)}
          onSubmit={submitEntry}
        />
        <PersonSheet
          visible={editPerson}
          person={person}
          onClose={() => setEditPerson(false)}
          onSubmit={(v) => api.updatePerson(personId, v)}
        />
      </SafeAreaView>
    </GradientBackground>
  );
}

const styles = themedStyles(() => ({
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  hero: { alignItems: 'center', paddingVertical: SPACING.xl },
  heroLabel: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13 },
  heroValue: { fontFamily: FONT.bold, fontSize: 38, letterSpacing: -1, marginVertical: SPACING.xs },
  actions: { flexDirection: 'row', gap: SPACING.sm, paddingHorizontal: SPACING.xl },
  action: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 72, backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 2 },
  actionText: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 11, marginTop: 6, textAlign: 'center' },
  secondary: { flexDirection: 'row', gap: SPACING.md, paddingHorizontal: SPACING.xl, marginTop: SPACING.lg },
  section: { color: COLORS.textPrimary, fontFamily: FONT.bold, fontSize: 18, paddingHorizontal: SPACING.xl, marginTop: SPACING.xxl, marginBottom: SPACING.md },
  listCard: { marginHorizontal: SPACING.xl, backgroundColor: COLORS.surface, borderRadius: 24, borderWidth: 1, borderColor: COLORS.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', padding: SPACING.lg, minHeight: 60 },
  sep: { height: 1, backgroundColor: COLORS.border, marginHorizontal: SPACING.lg },
  kind: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15 },
  hint: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
  amt: { fontFamily: FONT.bold, fontSize: 16, marginLeft: SPACING.md },
}));
