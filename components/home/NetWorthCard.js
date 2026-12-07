import React, { useMemo } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { COLORS, FONT, SPACING, themedStyles } from '../../constants/theme';
import { useData, useFeature } from '../../context/data/DataProvider';
import { formatAmount } from '../../utils/currency';
import { computeNetWorth } from '../../lib/netWorth';
import { hLight } from '../../utils/haptics';

// Everything you have minus everything you owe, for the active profile.
// Hidden until there is any money in a wallet or any debt to show.
const NetWorthCard = () => {
  const router = useRouter();
  const { settings, activeProfile } = useData();
  const { data: walletData } = useFeature('wallets');
  const { data: debtsData } = useFeature('debts');

  const net = useMemo(() => {
    const pid = activeProfile?.id;
    const wallets = (walletData?.wallets || []).filter((w) => !pid || w.profile_id === pid);
    return computeNetWorth({
      wallets,
      balances: walletData?.balances || {},
      pabo: debtsData?.pabo || 0,
      dibo: debtsData?.dibo || 0,
    });
  }, [walletData, debtsData, activeProfile?.id]);

  const hasAny = net.assets !== 0 || net.owedToYou !== 0 || net.owedByYou !== 0;
  if (!hasAny) return null;

  const money = (minor) => formatAmount(minor / 100, settings.currency);

  return (
    <View style={{ paddingHorizontal: SPACING.xl, marginTop: SPACING.lg }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Net worth ${money(net.total)}. Wallets ${money(net.assets)}, owed to you ${money(net.owedToYou)}, you owe ${money(net.owedByYou)}`}
        onPress={() => { hLight(); router.push('/wallets'); }}
        style={({ pressed }) => [styles.card, pressed && { backgroundColor: COLORS.surfacePressed }]}
      >
        <Text style={styles.label}>Net worth</Text>
        <Text style={[styles.value, net.total < 0 && { color: COLORS.expense }]} numberOfLines={1}>{money(net.total)}</Text>
        <View style={styles.breakdown}>
          <Breakdown label="Wallets" value={money(net.assets)} />
          <Breakdown label="Owed to you" value={money(net.owedToYou)} tone={COLORS.income} />
          <Breakdown label="You owe" value={money(net.owedByYou)} tone={COLORS.expense} />
        </View>
      </Pressable>
    </View>
  );
};

const Breakdown = ({ label, value, tone }) => (
  <View style={styles.item}>
    <Text style={styles.itemLabel} numberOfLines={1}>{label}</Text>
    <Text style={[styles.itemValue, tone && { color: tone }]} numberOfLines={1}>{value}</Text>
  </View>
);

const styles = themedStyles(() => ({
  card: {
    backgroundColor: COLORS.surface, borderRadius: 24, borderWidth: 1, borderColor: COLORS.border,
    padding: SPACING.lg,
  },
  label: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13 },
  value: { color: COLORS.textPrimary, fontFamily: FONT.bold, fontSize: 28, letterSpacing: -0.6, marginTop: 4, fontVariant: ['tabular-nums'] },
  breakdown: {
    flexDirection: 'row', marginTop: SPACING.md, paddingTop: SPACING.md,
    borderTopWidth: 1, borderTopColor: COLORS.border, gap: SPACING.md,
  },
  item: { flex: 1, minWidth: 0 },
  itemLabel: { color: COLORS.textMuted, fontFamily: FONT.regular, fontSize: 12 },
  itemValue: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 14, marginTop: 2, fontVariant: ['tabular-nums'] },
}));

export default NetWorthCard;
