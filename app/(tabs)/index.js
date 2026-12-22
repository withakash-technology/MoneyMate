import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, RefreshControl, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, FONT, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import HeroBalanceCard from '../../components/HeroBalanceCard';
import BudgetProgressBar from '../../components/BudgetProgressBar';
import QuickActions from '../../components/QuickActions';
import SyncIndicator from '../../components/SyncIndicator';
import { HomeFeatureCards } from '../../components/home/featureCards';
import SessionBanner from '../../components/SessionBanner';
import TransactionRow from '../../components/transactions/TransactionRow';
import EmptyState from '../../components/ui/EmptyState';
import Button from '../../components/ui/Button';
import ProfileSwitcherSheet from '../../components/profiles/ProfileSwitcherSheet';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/data/DataProvider';
import { greeting } from '../../utils/date';
import { hSelection } from '../../utils/haptics';

export default function Dashboard() {
  const router = useRouter();
  const { user } = useAuth();
  const { transactions, categories, settings, getMonthlyStats, refresh, profiles, activeProfile, switchProfile } = useData();
  const [refreshing, setRefreshing] = useState(false);
  const [profileSwitcher, setProfileSwitcher] = useState(false);

  const stats = useMemo(() => getMonthlyStats(new Date()), [getMonthlyStats]);
  const recent = useMemo(
    () => [...transactions].sort((a, b) => new Date(b.created_at || b.date) - new Date(a.created_at || a.date)).slice(0, 6),
    [transactions]
  );

  const name = settings.name?.trim() || user?.email?.split('@')?.[0] || 'You';
  const initial = name.charAt(0).toUpperCase();
  const expenseOnly = activeProfile?.mode === 'expense_only';

  const onRefresh = async () => {
    setRefreshing(true);
    try { await refresh(); } finally { setRefreshing(false); }
  };

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 130 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.primary} colors={[COLORS.primary]} />}
        >
          {/* Top bar: who + sync state */}
          <View style={styles.topBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open settings"
              onPress={() => router.push('/(tabs)/settings')}
              style={styles.avatar}
            >
              <Text style={styles.avatarText}>{initial}</Text>
            </Pressable>
            <View style={{ flex: 1, marginLeft: SPACING.md }}>
              <Text style={styles.greet}>{greeting()}</Text>
              <Text style={[TEXT_STYLES.h2, { textTransform: 'capitalize' }]} numberOfLines={1}>{name}</Text>
            </View>
            <SyncIndicator />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Settings"
              onPress={() => router.push('/(tabs)/settings')}
              hitSlop={8}
              style={styles.gear}
            >
              <Ionicons name="settings-outline" size={22} color={COLORS.textSecondary} />
            </Pressable>
          </View>

          <SessionBanner />

          {/* One tap switches profile; the last chip opens add / edit. */}
          {profiles && profiles.length > 0 && activeProfile ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginBottom: SPACING.md }}
              contentContainerStyle={styles.profileRow}
            >
              {profiles.map((p) => {
                const on = p.id === activeProfile.id;
                return (
                  <Pressable
                    key={p.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`Profile ${p.name}`}
                    onPress={() => { if (!on) { hSelection(); switchProfile(p.id); } }}
                    style={[styles.profileChip, on && { borderColor: p.color, backgroundColor: `${p.color}26` }]}
                  >
                    <Ionicons name={p.icon} size={16} color={on ? p.color : COLORS.textMuted} />
                    <Text style={[styles.profileText, !on && { color: COLORS.textSecondary }]}>{p.name}</Text>
                  </Pressable>
                );
              })}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add or edit profiles"
                onPress={() => setProfileSwitcher(true)}
                style={[styles.profileChip, styles.profileMore]}
              >
                <Ionicons name={profiles.length > 1 ? 'ellipsis-horizontal' : 'add'} size={18} color={COLORS.textSecondary} />
              </Pressable>
            </ScrollView>
          ) : null}

          <View style={{ paddingHorizontal: SPACING.xl }}>
            <HeroBalanceCard
              income={stats.income}
              expense={stats.expense}
              currency={settings.currency}
              mode={activeProfile?.mode || 'salary'}
              count={stats.count}
              trend={stats.dailyTrend}
            />
          </View>

          <View style={{ marginTop: SPACING.xl }}>
            <QuickActions expenseOnly={expenseOnly} />
          </View>

          <View style={{ paddingHorizontal: SPACING.xl, marginTop: SPACING.lg }}>
            <BudgetProgressBar
              used={stats.expense}
              budget={settings.monthly_budget}
              currency={settings.currency}
              onSet={() => router.push('/settings/budget')}
            />
          </View>

          <HomeFeatureCards />

          <View style={{ paddingHorizontal: SPACING.xl, marginTop: SPACING.xxl }}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Recent activity</Text>
              <Pressable accessibilityRole="link" onPress={() => router.push('/(tabs)/history')} hitSlop={12}>
                <Text style={styles.seeAll}>See all</Text>
              </Pressable>
            </View>

            {recent.length === 0 ? (
              <EmptyState
                icon="receipt-outline"
                title="No transactions yet"
                subtitle="What you add will show up here"
                action={<Button title="Add transaction" onPress={() => router.push('/add-transaction')} fullWidth={false} />}
              />
            ) : (
              <View style={styles.listCard}>
                {recent.map((tx, i) => (
                  <View key={tx.id}>
                    <TransactionRow
                      tx={tx}
                      category={categories.find((c) => c.id === tx.category_id)}
                      currency={settings.currency}
                      onPress={() => router.push(`/transaction/${tx.id}`)}
                    />
                    {i < recent.length - 1 ? <View style={styles.separator} /> : null}
                  </View>
                ))}
              </View>
            )}
          </View>
        </ScrollView>

        <ProfileSwitcherSheet visible={profileSwitcher} onClose={() => setProfileSwitcher(false)} />
      </SafeAreaView>
    </GradientBackground>
  );
}

const styles = themedStyles(() => ({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.xl, paddingTop: SPACING.md, paddingBottom: SPACING.md },
  avatar: { width: 48, height: 48, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.tint, borderWidth: 1, borderColor: COLORS.tintBorder },
  gear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: SPACING.xs },
  avatarText: { color: COLORS.primary, fontFamily: FONT.bold, fontSize: 20 },
  greet: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13 },
  profileRow: { paddingHorizontal: SPACING.xl, gap: SPACING.sm },
  profileChip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.md, minHeight: 40, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface },
  profileMore: { minWidth: 40, justifyContent: 'center' },
  profileText: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 13, marginLeft: 6 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.md },
  sectionTitle: { color: COLORS.textPrimary, fontFamily: FONT.bold, fontSize: 18, letterSpacing: -0.3 },
  seeAll: { color: COLORS.primary, fontFamily: FONT.semibold, fontSize: 14 },
  listCard: { backgroundColor: COLORS.surface, borderRadius: 24, borderWidth: 1, borderColor: COLORS.border, overflow: 'hidden' },
  separator: { height: 1, backgroundColor: COLORS.border, marginLeft: 78, marginRight: SPACING.lg },
}));
