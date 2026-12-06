import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, FONT, RADIUS, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import EmptyState from '../../components/ui/EmptyState';
import Button from '../../components/ui/Button';
import PersonSheet from '../../components/debts/PersonSheet';
import { useFeature, useData } from '../../context/data/DataProvider';
import { useToast } from '../../components/ui/Toast';
import { formatAmount } from '../../utils/currency';
import { fmt } from '../../utils/date';
import { sortPeople, filterPeople, nextDueFor } from '../../lib/debts';

export default function DebtsHome() {
  const router = useRouter();
  const { data, api } = useFeature('debts');
  const { settings } = useData();
  const { show } = useToast();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const currency = settings?.currency;
  const people = data?.people || [];
  const balances = data?.balances || {};

  const list = useMemo(() => sortPeople(filterPeople(people, query), balances), [people, balances, query]);

  const addPerson = async (v) => {
    const p = await api.addPerson(v);
    show('Person added', { variant: 'success' });
    router.push(`/debts/${p.id}`);
  };

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={styles.top}>
          <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} hitSlop={12} style={styles.back}>
            <Ionicons name="chevron-back" size={22} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={[TEXT_STYLES.h1, { flex: 1 }]}>Dena-Paona</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Add person" onPress={() => setAdding(true)} hitSlop={12} style={styles.back}>
            <Ionicons name="person-add-outline" size={20} color={COLORS.primary} />
          </Pressable>
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 60 }}>
          <View style={styles.totals}>
            <View style={[styles.total, { borderColor: `${COLORS.income}55` }]}>
              <Text style={styles.totalLabel}>Pabo</Text>
              <Text style={[styles.totalValue, { color: COLORS.income }]}>{formatAmount((data?.pabo || 0) / 100, currency)}</Text>
            </View>
            <View style={[styles.total, { borderColor: `${COLORS.expense}55` }]}>
              <Text style={styles.totalLabel}>Dibo</Text>
              <Text style={[styles.totalValue, { color: COLORS.expense }]}>{formatAmount((data?.dibo || 0) / 100, currency)}</Text>
            </View>
          </View>

          {people.length > 0 ? (
            <View style={styles.search}>
              <Ionicons name="search" size={16} color={COLORS.textMuted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search people"
                placeholderTextColor={COLORS.textMuted}
                style={styles.searchInput}
                accessibilityLabel="Search people"
              />
            </View>
          ) : null}

          {people.length === 0 ? (
            <EmptyState
              icon="people-outline"
              title="No one yet"
              subtitle="Track money you lent (Pabo) and money you owe (Dibo)."
              action={<Button title="Add person" onPress={() => setAdding(true)} fullWidth={false} />}
            />
          ) : (
            <View style={styles.listCard}>
              {list.map((p, i) => {
                const bal = balances[p.id] || 0;
                const due = nextDueFor(data, p.id);
                return (
                  <View key={p.id}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${p.name}, ${bal > 0 ? 'Pabo' : bal < 0 ? 'Dibo' : 'settled'}`}
                      onPress={() => router.push(`/debts/${p.id}`)}
                      style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
                    >
                      <View style={styles.avatar}>
                        <Text style={styles.avatarText}>{(p.name || '?').charAt(0).toUpperCase()}</Text>
                      </View>
                      <View style={{ flex: 1, marginLeft: SPACING.md }}>
                        <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                        {due ? <Text style={styles.hint}>Due {fmt(due)}</Text> : null}
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={[styles.amount, { color: bal > 0 ? COLORS.income : bal < 0 ? COLORS.expense : COLORS.textMuted }]}>
                          {bal === 0 ? 'Settled' : formatAmount(Math.abs(bal) / 100, currency)}
                        </Text>
                        {bal !== 0 ? <Text style={styles.hint}>{bal > 0 ? 'Pabo' : 'Dibo'}</Text> : null}
                      </View>
                    </Pressable>
                    {i < list.length - 1 ? <View style={styles.sep} /> : null}
                  </View>
                );
              })}
              {list.length === 0 ? <Text style={[styles.hint, { padding: SPACING.lg }]}>No match</Text> : null}
            </View>
          )}
        </ScrollView>

        <PersonSheet visible={adding} onClose={() => setAdding(false)} onSubmit={addPerson} />
      </SafeAreaView>
    </GradientBackground>
  );
}

const styles = themedStyles(() => ({
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.xl, paddingVertical: SPACING.md },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  totals: { flexDirection: 'row', gap: SPACING.md, paddingHorizontal: SPACING.xl, marginTop: SPACING.sm },
  total: { flex: 1, backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, borderWidth: 1, padding: SPACING.lg },
  totalLabel: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13 },
  totalValue: { fontFamily: FONT.bold, fontSize: 22, marginTop: 4, letterSpacing: -0.4 },
  search: { flexDirection: 'row', alignItems: 'center', marginHorizontal: SPACING.xl, marginTop: SPACING.lg, paddingHorizontal: SPACING.md, minHeight: 44, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  searchInput: { flex: 1, marginLeft: SPACING.sm, color: COLORS.textPrimary, fontFamily: FONT.regular, fontSize: 15, paddingVertical: 8 },
  listCard: { marginHorizontal: SPACING.xl, marginTop: SPACING.lg, backgroundColor: COLORS.surface, borderRadius: 24, borderWidth: 1, borderColor: COLORS.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', padding: SPACING.lg, minHeight: 68 },
  sep: { height: 1, backgroundColor: COLORS.border, marginHorizontal: SPACING.lg },
  avatar: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.tint, borderWidth: 1, borderColor: COLORS.tintBorder },
  avatarText: { color: COLORS.primary, fontFamily: FONT.bold, fontSize: 18 },
  name: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 16 },
  amount: { fontFamily: FONT.bold, fontSize: 16 },
  hint: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
}));
