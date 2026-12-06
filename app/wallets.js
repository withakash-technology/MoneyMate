import { Alert } from '../lib/alert';
import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, FONT, RADIUS, SPACING, TEXT_STYLES, themedStyles } from '../constants/theme';
import GradientBackground from '../components/GradientBackground';
import Button from '../components/ui/Button';
import Chip from '../components/ui/Chip';
import Input from '../components/ui/Input';
import Sheet from '../components/ui/Sheet';
import SheetHeader from '../components/ui/SheetHeader';
import EmptyState from '../components/ui/EmptyState';
import CategoryIcon from '../components/ui/CategoryIcon';
import { useData, useFeature } from '../context/data/DataProvider';
import { useToast } from '../components/ui/Toast';
import { formatAmount, getCurrencySymbol } from '../utils/currency';
import { parseAmountInput, toInputText } from '../lib/money';
import { totalBalance } from '../lib/balances';
import { hSuccess, hError, hLight } from '../utils/haptics';
import { logError } from '../lib/log';

const KINDS = [
  { value: 'cash', label: 'Cash', icon: 'cash-outline' },
  { value: 'bkash', label: 'bKash', icon: 'phone-portrait-outline' },
  { value: 'nagad', label: 'Nagad', icon: 'phone-portrait-outline' },
  { value: 'rocket', label: 'Rocket', icon: 'phone-portrait-outline' },
  { value: 'bank', label: 'Bank', icon: 'business-outline' },
  { value: 'card', label: 'Card', icon: 'card-outline' },
  { value: 'other', label: 'Other', icon: 'wallet-outline' },
];
const feeText = (v) => (v == null ? '' : String(v));

export default function Wallets() {
  const router = useRouter();
  const { settings, activeProfile } = useData();
  const { data, api } = useFeature('wallets');
  const { show } = useToast();
  const [editing, setEditing] = useState(null); // null | 'new' | wallet
  const [showArchived, setShowArchived] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('bank');
  const [balance, setBalance] = useState('');
  const [fee, setFee] = useState('');
  const [saving, setSaving] = useState(false);

  const currency = settings.currency;
  const all = useMemo(
    () => (data?.wallets || []).filter((w) => !activeProfile?.id || w.profile_id === activeProfile.id),
    [data, activeProfile?.id]
  );
  const balances = data?.balances || {};
  const active = all.filter((w) => !w.is_archived);
  const archived = all.filter((w) => w.is_archived);
  const total = totalBalance(all, balances) / 100;

  const open = (w) => {
    setEditing(w || 'new');
    setName(w?.name || '');
    setKind(w?.kind || 'bank');
    setBalance(w ? toInputText(balances[w.id] || 0) : '');
    setFee(feeText(w?.fee_pct));
  };
  const close = () => setEditing(null);

  const onSave = async () => {
    if (saving || !api) return;
    if (!name.trim()) { hError(); show('Enter a wallet name', { variant: 'error' }); return; }
    const feeVal = fee.trim() === '' ? null : Number(fee);
    if (feeVal != null && (!Number.isFinite(feeVal) || feeVal < 0 || feeVal > 100)) { hError(); show('Enter a valid fee %', { variant: 'error' }); return; }
    const balMinor = balance.trim() === '' ? 0 : parseAmountInput(balance);
    if (balMinor == null) { hError(); show('Enter a valid amount', { variant: 'error' }); return; }
    setSaving(true);
    try {
      if (editing === 'new') {
        await api.addWallet({ name, kind, opening_balance_minor: balMinor, fee_pct: feeVal });
        show('Wallet added', { variant: 'success' });
      } else {
        await api.updateWallet(editing.id, { name, kind, fee_pct: feeVal });
        if (balMinor !== (balances[editing.id] || 0)) await api.adjustBalance(editing.id, balMinor);
        show('Wallet updated', { variant: 'success' });
      }
      hSuccess();
      close();
    } catch (e) {
      logError('wallets.save', e);
      hError();
      show('Could not save wallet', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const onArchive = async (w, archive) => {
    try {
      const ok = await api.archiveWallet(w.id, archive);
      if (!ok) { show('The Cash wallet cannot be archived', { variant: 'error' }); return; }
      hSuccess();
      close();
    } catch (e) { logError('wallets.archive', e); hError(); show('Could not update wallet', { variant: 'error' }); }
  };

  const onDelete = (w) => {
    Alert.alert('Delete wallet?', `${w.name} will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            const ok = await api.deleteWallet(w.id);
            if (!ok) { hError(); show('This wallet has transactions. Archive it instead.', { variant: 'error' }); return; }
            hSuccess();
            close();
          } catch (e) { logError('wallets.delete', e); hError(); show('Could not delete', { variant: 'error' }); }
        },
      },
    ]);
  };

  const renderWallet = (w) => {
    const bal = (balances[w.id] || 0) / 100;
    return (
      <Pressable
        key={w.id}
        accessibilityRole="button"
        accessibilityLabel={`${w.name}, ${formatAmount(bal, currency)}. Show transactions`}
        onPress={() => { hLight(); router.push({ pathname: '/(tabs)/history', params: { wallet_id: w.id } }); }}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: COLORS.surfacePressed }]}
      >
        <CategoryIcon name={w.icon || 'wallet-outline'} color={w.color || COLORS.primary} size={46} />
        <View style={{ flex: 1, marginLeft: SPACING.md }}>
          <Text style={styles.name} numberOfLines={1}>{w.name}</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {w.fee_pct ? `${w.fee_pct}% cash-out fee` : KINDS.find((k) => k.value === w.kind)?.label || 'Wallet'}
          </Text>
        </View>
        <Text style={[styles.balance, bal < 0 && { color: COLORS.expense }]}>{formatAmount(bal, currency)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${w.name}`} hitSlop={10} onPress={() => open(w)} style={styles.editBtn}>
          <Ionicons name="create-outline" size={18} color={COLORS.textSecondary} />
        </Pressable>
      </Pressable>
    );
  };

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <View style={styles.headerRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} hitSlop={10} style={styles.back}>
            <Ionicons name="chevron-back" size={22} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={[TEXT_STYLES.h2, { flex: 1, marginLeft: SPACING.md }]}>Wallets</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Add wallet" onPress={() => open(null)} hitSlop={10} style={styles.back}>
            <Ionicons name="add" size={22} color={COLORS.textPrimary} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
          <View style={styles.totalCard}>
            <Text style={TEXT_STYLES.label}>Total balance</Text>
            <Text style={styles.total}>{formatAmount(total, currency)}</Text>
          </View>

          {active.length === 0 ? (
            <EmptyState icon="wallet-outline" title="No wallets yet" subtitle="Add a wallet to track where your money is." />
          ) : (
            <View style={styles.card}>
              {active.map((w, i) => (
                <View key={w.id}>
                  {renderWallet(w)}
                  {i < active.length - 1 ? <View style={styles.separator} /> : null}
                </View>
              ))}
            </View>
          )}

          {archived.length > 0 ? (
            <>
              <Pressable onPress={() => setShowArchived((v) => !v)} style={styles.archivedToggle} accessibilityRole="button">
                <Text style={styles.archivedText}>{showArchived ? 'Hide' : 'Show'} archived ({archived.length})</Text>
              </Pressable>
              {showArchived ? (
                <View style={styles.card}>
                  {archived.map((w, i) => (
                    <View key={w.id}>
                      {renderWallet(w)}
                      {i < archived.length - 1 ? <View style={styles.separator} /> : null}
                    </View>
                  ))}
                </View>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      </SafeAreaView>

      <Sheet visible={!!editing} onClose={close}>
        <SheetHeader title={editing === 'new' ? 'New wallet' : 'Edit wallet'} onClose={close} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.xl }}>
          <Input label="Name" value={name} onChangeText={setName} placeholder="e.g. bKash Personal" autoCapitalize="words" variant="underline" />
          {editing && editing !== 'new' && editing.is_default ? null : (
            <>
              <Text style={styles.label}>Type</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: SPACING.sm, marginBottom: SPACING.lg }} keyboardShouldPersistTaps="handled">
                {KINDS.filter((k) => k.value !== 'cash' || kind === 'cash').map((k) => (
                  <Chip key={k.value} size="sm" label={k.label} icon={k.icon} selected={kind === k.value} onPress={() => setKind(k.value)} />
                ))}
              </ScrollView>
            </>
          )}
          <Input
            label={editing === 'new' ? `Opening balance (${getCurrencySymbol(currency)})` : `Current balance (${getCurrencySymbol(currency)})`}
            value={balance}
            onChangeText={(v) => setBalance(v.replace(/[^0-9.]/g, ''))}
            placeholder="0"
            keyboardType="decimal-pad"
            variant="underline"
            hint={editing === 'new' ? undefined : 'Changing this adjusts the opening balance so the wallet matches.'}
          />
          <Input
            label="Cash-out fee % (optional)"
            value={fee}
            onChangeText={(v) => setFee(v.replace(/[^0-9.]/g, ''))}
            placeholder="e.g. 1.85"
            keyboardType="decimal-pad"
            variant="underline"
            hint="Prefills the charge when you transfer out of this wallet."
          />
          <Button title="Save" onPress={onSave} loading={saving} disabled={saving} style={{ marginTop: SPACING.xl }} />
          {editing && editing !== 'new' && !editing.is_default ? (
            <>
              <Button
                title={editing.is_archived ? 'Unarchive' : 'Archive'}
                variant="outline"
                onPress={() => onArchive(editing, !editing.is_archived)}
                style={{ marginTop: SPACING.md }}
              />
              <Button title="Delete wallet" variant="danger" onPress={() => onDelete(editing)} style={{ marginTop: SPACING.md }} />
            </>
          ) : null}
        </ScrollView>
      </Sheet>
    </GradientBackground>
  );
}

const styles = themedStyles(() => ({
  headerRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.xl, paddingTop: SPACING.md, paddingBottom: SPACING.lg },
  back: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border,
    alignItems: 'center', justifyContent: 'center',
  },
  totalCard: { backgroundColor: COLORS.surface, borderRadius: RADIUS.xl, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.xl, marginBottom: SPACING.lg },
  total: { color: COLORS.textPrimary, fontFamily: FONT.bold, fontSize: 34, letterSpacing: -1.2, marginTop: 6 },
  card: { backgroundColor: COLORS.surface, borderRadius: 24, borderWidth: 1, borderColor: COLORS.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.lg, paddingVertical: 12, minHeight: 72 },
  name: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15 },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12.5, marginTop: 3 },
  balance: { color: COLORS.textPrimary, fontFamily: FONT.bold, fontSize: 16, letterSpacing: -0.3, marginLeft: SPACING.sm },
  editBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
  separator: { height: 1, backgroundColor: COLORS.border, marginLeft: 78, marginRight: SPACING.lg },
  archivedToggle: { paddingVertical: SPACING.lg, alignItems: 'center' },
  archivedText: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13 },
  label: { color: COLORS.textSecondary, fontFamily: FONT.semibold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', marginTop: SPACING.md, marginBottom: SPACING.sm },
}));
