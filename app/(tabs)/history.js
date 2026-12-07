import { Alert } from '../../lib/alert';
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, FlatList, RefreshControl, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, FONT, RADIUS, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import Input from '../../components/ui/Input';
import Chip from '../../components/ui/Chip';
import EmptyState from '../../components/ui/EmptyState';
import Button from '../../components/ui/Button';
import TransactionRow from '../../components/transactions/TransactionRow';
import DownloadPdfSheet from '../../components/DownloadPdfSheet';
import DateRangeSheet from '../../components/DateRangeSheet';
import { useData, useFeature } from '../../context/data/DataProvider';
import { fmtRelative, monthRange, subMonths, safeParse, fmt, startOfDay, endOfDay } from '../../utils/date';
import { formatAmount } from '../../utils/currency';
import { useToast } from '../../components/ui/Toast';
import { hError, hSuccess } from '../../utils/haptics';

const FILTERS = [
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'all', label: 'All' },
  { value: 'income', label: 'Income' },
  { value: 'expense', label: 'Expense' },
  { value: 'custom', label: 'Custom range' },
];

export default function History() {
  const router = useRouter();
  const { transactions, categories, settings, deleteTransaction, refresh, activeProfile } = useData();
  const { show } = useToast();
  const { data: walletData } = useFeature('wallets');
  const params = useLocalSearchParams();
  const [walletFilter, setWalletFilter] = useState(typeof params.wallet_id === 'string' ? params.wallet_id : null);
  useEffect(() => { if (typeof params.wallet_id === 'string') setWalletFilter(params.wallet_id); }, [params.wallet_id]);
  const wallets = useMemo(() => (walletData?.wallets || []).filter((w) => (!activeProfile?.id || w.profile_id === activeProfile.id) && (!w.is_archived || w.id === walletFilter)), [walletData, walletFilter, activeProfile?.id]);
  const defaultWalletIds = useMemo(() => new Set((walletData?.wallets || []).filter((w) => w.is_default).map((w) => w.id)), [walletData]);
  const [query, setQuery] = useState('');
  // Default to "This month" — opening History now lands on the current
  // month's spending, which is what most users want to see first.
  const [filter, setFilter] = useState('this_month');
  const [customRange, setCustomRange] = useState({ from: null, to: null });
  const [rangeSheetOpen, setRangeSheetOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);

  // Hide the Income / Expense type chips entirely in expense-only mode —
  // they'd just be confusing (income chip would always be empty, expense
  // chip is the same as "all").
  const visibleFilters = useMemo(
    () => (activeProfile?.mode === 'expense_only'
      ? FILTERS.filter((f) => f.value !== 'income' && f.value !== 'expense')
      : FILTERS),
    [activeProfile?.mode]
  );
  const [refreshing, setRefreshing] = useState(false);

  const filtered = useMemo(() => {
    let list = [...transactions];
    if (walletFilter) {
      // Rows with no wallet belong to the default Cash wallet.
      const isDefault = defaultWalletIds.has(walletFilter);
      list = list.filter((t) => t.wallet_id === walletFilter || t.to_wallet_id === walletFilter || (isDefault && !t.wallet_id));
    }
    if (filter === 'income' || filter === 'expense') {
      list = list.filter((t) => t.type === filter);
    } else if (filter === 'this_month') {
      const { start, end } = monthRange(new Date());
      list = list.filter((t) => {
        const d = safeParse(t.created_at || t.date);
        return d >= start && d <= end;
      });
    } else if (filter === 'last_month') {
      const { start, end } = monthRange(subMonths(new Date(), 1));
      list = list.filter((t) => {
        const d = safeParse(t.created_at || t.date);
        return d >= start && d <= end;
      });
    } else if (filter === 'custom' && customRange.from && customRange.to) {
      const start = startOfDay(customRange.from);
      const end = endOfDay(customRange.to);
      list = list.filter((t) => {
        const d = safeParse(t.created_at || t.date);
        return d >= start && d <= end;
      });
    }
    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter((t) => {
        const cat = categories.find((c) => c.id === t.category_id);
        return (
          (t.title || '').toLowerCase().includes(q) ||
          (t.note || '').toLowerCase().includes(q) ||
          (cat?.name || '').toLowerCase().includes(q)
        );
      });
    }
    list.sort((a, b) => new Date(b.created_at || b.date) - new Date(a.created_at || a.date));
    return list;
  }, [transactions, categories, filter, query, customRange.from, customRange.to, walletFilter, defaultWalletIds]);

  // One card per day: header shows the day and its net, rows below.
  const sections = useMemo(() => {
    const map = new Map();
    for (const t of filtered) {
      const key = fmtRelative(t.created_at || t.date);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(t);
    }
    return Array.from(map, ([title, items]) => ({
      key: `d-${title}`,
      title,
      items,
      // Transfers only move money between wallets, so they never count toward the day's net.
      net: items.reduce((s, t) => s + (t.type === 'income' ? t.amount_minor : t.type === 'expense' ? -t.amount_minor : 0), 0) / 100,
    }));
  }, [filtered]);

  const totalIncome = filtered.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount_minor, 0) / 100;
  const totalExpense = filtered.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount_minor, 0) / 100;

  const onRefresh = async () => {
    setRefreshing(true);
    try { await refresh(); } finally { setRefreshing(false); }
  };

  const onDelete = (tx) => {
    Alert.alert('Delete transaction?', tx.title || 'This transaction will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteTransaction(tx.id);
            hSuccess();
            show('Deleted', { variant: 'success' });
          } catch {
            hError();
            show('Could not delete', { variant: 'error' });
          }
        },
      },
    ]);
  };

  const renderItem = ({ item }) => (
    <View style={styles.dayWrap}>
      <View style={styles.dayHeader}>
        <Text style={styles.dayTitle}>{item.title}</Text>
        <Text style={[styles.dayNet, { color: item.net >= 0 ? COLORS.income : COLORS.textSecondary }]}>
          {item.net >= 0 ? '+' : '-'}{formatAmount(Math.abs(item.net), settings.currency)}
        </Text>
      </View>
      <View style={styles.dayCard}>
        {item.items.map((tx, i) => (
          <View key={tx.id}>
            <TransactionRow
              tx={tx}
              category={categories.find((c) => c.id === tx.category_id)}
              currency={settings.currency}
              onPress={() => router.push(`/transaction/${tx.id}`)}
              onLongPress={onDelete}
            />
            {i < item.items.length - 1 ? <View style={styles.separator} /> : null}
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[TEXT_STYLES.h1]}>History</Text>
            <Text style={{ color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14, marginTop: 4 }}>
              {filtered.length} {filtered.length === 1 ? 'transaction' : 'transactions'}
            </Text>
            {totalIncome > 0 || totalExpense > 0 ? (
              <View style={{ flexDirection: 'row', marginTop: 6, gap: SPACING.md }}>
                {totalIncome > 0 ? (
                  <Text style={{ color: COLORS.income, fontFamily: FONT.semibold, fontSize: 13 }}>
                    +{formatAmount(totalIncome, settings.currency)}
                  </Text>
                ) : null}
                {totalExpense > 0 ? (
                  <Text style={{ color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 13 }}>
                    -{formatAmount(totalExpense, settings.currency)}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
          <Pressable
            onPress={() => setDownloadOpen(true)}
            hitSlop={8}
            style={({ pressed }) => [
              styles.downloadBtn,
              pressed && { backgroundColor: COLORS.surfacePressed },
            ]}
          >
            <Ionicons name="download-outline" size={18} color={COLORS.primary} />
            <Text style={styles.downloadBtnText}>Download</Text>
          </Pressable>
        </View>

        <View style={{ paddingHorizontal: SPACING.xl }}>
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder="Search transactions"
            leftIcon="search"
            variant="surface"
            style={{ marginBottom: SPACING.md }}
            autoCapitalize="none"
          />
        </View>

        <View style={styles.filterBar}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: SPACING.xl, gap: SPACING.sm }}
          >
            {visibleFilters.map((f) => {
              // Custom-range chip behaves a bit differently: tapping it
              // opens the date picker. When a range is set, its label
              // shows the actual span (e.g. "May 1 – May 12").
              const isCustom = f.value === 'custom';
              const customLabel =
                isCustom && customRange.from && customRange.to
                  ? `${fmt(customRange.from, 'MMM d')} – ${fmt(customRange.to, 'MMM d')}`
                  : f.label;
              return (
                <Chip
                  key={f.value}
                  label={customLabel}
                  selected={filter === f.value}
                  onPress={() => {
                    if (isCustom) {
                      setRangeSheetOpen(true);
                    } else {
                      setFilter(f.value);
                    }
                  }}
                />
              );
            })}
          </ScrollView>
        </View>

        {wallets.length > 1 ? (
          <View style={styles.filterBar}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: SPACING.xl, gap: SPACING.sm }}>
              <Chip size="sm" label="All wallets" icon="wallet-outline" selected={!walletFilter} onPress={() => setWalletFilter(null)} />
              {wallets.map((w) => (
                <Chip key={w.id} size="sm" label={w.name} selected={walletFilter === w.id} onPress={() => setWalletFilter(walletFilter === w.id ? null : w.id)} />
              ))}
            </ScrollView>
          </View>
        ) : null}

        {sections.length === 0 ? (
          <View style={styles.emptyWrap}>
            <EmptyState
              icon="search-outline"
              title="No transactions found"
              subtitle={query ? 'Try a different search term' : 'Nothing matches this period and filter'}
              action={<Button title="Add transaction" onPress={() => router.push('/add-transaction')} fullWidth={false} />}
            />
          </View>
        ) : (
          <FlatList
            data={sections}
            keyExtractor={(item) => item.key}
            renderItem={renderItem}
            contentContainerStyle={{ paddingTop: SPACING.xs, paddingBottom: 140, paddingHorizontal: SPACING.xl }}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} colors={[COLORS.primary]} />
            }
          />
        )}

        <DownloadPdfSheet
          visible={downloadOpen}
          onClose={() => setDownloadOpen(false)}
        />
        <DateRangeSheet
          visible={rangeSheetOpen}
          initialFrom={customRange.from}
          initialTo={customRange.to}
          onClose={() => setRangeSheetOpen(false)}
          onApply={(from, to) => {
            setCustomRange({ from, to });
            setFilter('custom');
            setRangeSheetOpen(false);
          }}
        />
      </SafeAreaView>
    </GradientBackground>
  );
}

const styles = themedStyles(() => ({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  downloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: `${COLORS.primary}55`,
    backgroundColor: `${COLORS.primary}18`,
    marginTop: 6,
  },
  downloadBtnText: {
    color: COLORS.primary,
    fontFamily: FONT.semibold,
    fontSize: 13,
    marginLeft: 6,
  },
  filterBar: {
    paddingBottom: SPACING.md,
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingBottom: 120,
  },
  dayWrap: { marginTop: SPACING.lg },
  dayHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: SPACING.sm, paddingHorizontal: 4 },
  dayTitle: { color: COLORS.textPrimary, fontFamily: FONT.bold, fontSize: 16, letterSpacing: -0.2 },
  dayNet: { fontFamily: FONT.semibold, fontSize: 13 },
  dayCard: { backgroundColor: COLORS.surface, borderRadius: 24, borderWidth: 1, borderColor: COLORS.border, overflow: 'hidden' },
  separator: { height: 1, backgroundColor: COLORS.border, marginLeft: 78, marginRight: SPACING.lg },
}));
