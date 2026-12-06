import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Alert, Share, Modal, Platform } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, FONT, RADIUS, SHADOWS, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import SyncIndicator from '../../components/SyncIndicator';
import Sheet from '../../components/ui/Sheet';
import SheetHeader from '../../components/ui/SheetHeader';
import ProfileSwitcherSheet from '../../components/profiles/ProfileSwitcherSheet';
import Input from '../../components/ui/Input';
import CategoryIcon from '../../components/ui/CategoryIcon';
import Button from '../../components/ui/Button';
import Toggle from '../../components/ui/Toggle';
import Chip from '../../components/ui/Chip';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/data/DataProvider';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../components/ui/Toast';
import { getEngine, syncNow } from '../../lib/sync';
import { logError } from '../../lib/log';
import { FeatureSettingsSections } from '../../components/settings/featureSections';
import { saveBackupToDevice, pickBackupFile, importBackup } from '../../lib/backup';
import { getDb } from '../../lib/db/expo';
import { supabase } from '../../lib/supabase';
import { clearLocalDataTables, KEYS, remove } from '../../lib/storage';
import { CURRENCY_OPTIONS, formatAmount } from '../../utils/currency';
import { fmt } from '../../utils/date';
import { hSuccess, hError } from '../../utils/haptics';
import { checkForUpdate, startUpdateDownload, getCurrentVersion } from '../../lib/updates';
import UpdateModal from '../../components/UpdateModal';

const THEME_OPTIONS = [
  { value: 'system', label: 'System', icon: 'phone-portrait-outline', hint: 'Match your phone\'s setting' },
  { value: 'light', label: 'Light', icon: 'sunny-outline', hint: 'Warm cream with red accents' },
  { value: 'dark', label: 'Dark', icon: 'moon-outline', hint: 'Deep ink with ember red' },
];

export default function Settings() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const {
    transactions, categories, recurring, settings, syncStatus,
    updateBudget, updateSettings, deleteRecurring, updateRecurring,
    profiles, activeProfile, refresh,
  } = useData();
  const { show } = useToast();
  const { mode: themeMode, setMode: setThemeMode } = useTheme();
  const [themeSheet, setThemeSheet] = useState(false);

  const [budgetSheet, setBudgetSheet] = useState(false);
  const [budgetInput, setBudgetInput] = useState(String(settings.monthly_budget || ''));
  const [thresholdInput, setThresholdInput] = useState(String(settings.alert_threshold || 80));

  const [recurringSheet, setRecurringSheet] = useState(false);
  const [currencySheet, setCurrencySheet] = useState(false);
  const [deleteSheet, setDeleteSheet] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);

  const [profilesSheet, setProfilesSheet] = useState(false);

  const [profileSheet, setProfileSheet] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileMobile, setProfileMobile] = useState('');
  const [profileBirth, setProfileBirth] = useState(null);
  const [profileBirthOpen, setProfileBirthOpen] = useState(false);

  // In-app update check (queries public.app_versions in Supabase, compares
  // against the running app's version, opens the GitHub APK URL if newer).
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [updateDownloading, setUpdateDownloading] = useState(false);

  const onCheckUpdate = async () => {
    if (updateChecking) return;
    setUpdateChecking(true);
    try {
      const info = await checkForUpdate();
      setUpdateInfo(info);
      if (info.hasUpdate) {
        hSuccess();
        setUpdateModalOpen(true);
      } else {
        hSuccess();
        show("You're on the latest version", {
          variant: 'success',
          description: `v${info.current}`,
        });
      }
    } catch (e) {
      hError();
      show('Could not check for updates', { variant: 'error', description: e?.message });
    } finally {
      setUpdateChecking(false);
    }
  };

  const onStartUpdate = async () => {
    if (!updateInfo?.apkUrl) {
      hError();
      show('Download URL is missing', {
        variant: 'error',
        description: 'Set apk_url in app_versions and try again.',
      });
      return;
    }
    setUpdateDownloading(true);
    try {
      await startUpdateDownload(updateInfo.apkUrl);
      // Don't close the modal — user might switch back to the app while the
      // browser downloads. Tapping "Later" still works.
    } catch (e) {
      hError();
      show('Could not open the download', { variant: 'error', description: e?.message });
    } finally {
      setUpdateDownloading(false);
    }
  };

  const openProfileSheet = () => {
    setProfileName(settings.name || '');
    setProfileMobile(settings.mobile_number || '');
    setProfileBirth(settings.birth_date ? new Date(settings.birth_date) : null);
    setProfileSheet(true);
  };

  const saveProfile = async () => {
    try {
      await updateSettings({
        name: profileName.trim() || null,
        mobile_number: profileMobile.trim() || null,
        birth_date: profileBirth ? profileBirth.toISOString().slice(0, 10) : null,
      });
      hSuccess();
      show('Profile saved', { variant: 'success' });
      setProfileSheet(false);
    } catch (e) {
      hError();
      show('Could not save profile', { variant: 'error', description: e?.message });
    }
  };

  const [syncing, setSyncing] = useState(false);

  const onSaveBackup = async () => {
    const r = await saveBackupToDevice(user?.id);
    if (r.ok) {
      hSuccess();
      show('Backup saved', { variant: 'success', description: `${r.counts.transactions} transactions` });
    } else if (r.reason !== 'cancelled') {
      hError();
      show('Could not save the backup', { variant: 'error', description: r.error });
    }
  };

  // Restore only ADDS what is missing from this device, never overwrites.
  const onRestoreBackup = async () => {
    try {
      const backup = await pickBackupFile();
      if (!backup) return;
      await syncNow({ manual: true }); // so "missing" means missing from the cloud too
      const db = await getDb();
      const plan = await importBackup(db, backup, { userId: user?.id, dryRun: true });
      const n = plan.added.transactions + plan.added.profiles + plan.added.categories + plan.added.recurring_transactions;
      if (n === 0) {
        show('Nothing to restore', { variant: 'success', description: 'Everything in this backup is already in your account.' });
        return;
      }
      Alert.alert(
        'Restore from backup?',
        `This will add ${plan.added.transactions} transaction${plan.added.transactions === 1 ? '' : 's'} that are missing from your account. Existing data is not changed.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            onPress: async () => {
              try {
                await importBackup(db, backup, { userId: user?.id });
                await refresh();
                hSuccess();
                show('Backup restored', { variant: 'success' });
              } catch (e) {
                logError('settings.restore', e);
                hError();
                show('Restore failed', { variant: 'error', description: e?.message });
              }
            },
          },
        ]
      );
    } catch (e) {
      logError('settings.restorePick', e);
      hError();
      show('Could not read the backup', { variant: 'error', description: e?.message });
    }
  };

  const onForceSync = async () => {
    setSyncing(true);
    try {
      const st = await syncNow({ manual: true });
      if (st.phase === 'session_expired') {
        hError();
        show('Session expired', { variant: 'error', description: 'Sign in again to sync.' });
      } else if (st.phase === 'offline') {
        hError();
        show("You're offline", { variant: 'warning', description: 'Changes will sync when you reconnect.' });
      } else if (st.dead > 0) {
        hError();
        show('Some changes could not sync', { variant: 'warning', description: 'Open Sync issues to retry or discard them.' });
        router.push('/sync-issues');
      } else if (st.pending > 0 || st.error) {
        hError();
        show('Sync incomplete', { variant: 'warning', description: st.error || `${st.pending} change(s) still pending.` });
      } else {
        hSuccess();
        show('Synced successfully', { variant: 'success' });
      }
    } catch (e) {
      logError('settings.forceSync', e);
      hError();
      show('Sync failed', { variant: 'error' });
    } finally {
      setSyncing(false);
    }
  };

  const doLogout = async () => {
    await signOut();
    router.replace('/(auth)/welcome');
  };

  const onLogout = async () => {
    // Logging out clears this device's copy. Anything not yet uploaded would
    // be lost for good, so say so instead of promising "local data stays".
    const engineState = await (await getEngine()).refreshState();
    const pending = engineState.pending + engineState.dead;
    if (pending > 0) {
      Alert.alert(
        'Unsynced changes',
        `${pending} change${pending === 1 ? ' hasn\'t' : 's haven\'t'} been uploaded yet. Logging out now will lose ${pending === 1 ? 'it' : 'them'}.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sync now', onPress: onForceSync },
          { text: 'Logout anyway', style: 'destructive', onPress: doLogout },
        ]
      );
      return;
    }
    Alert.alert('Logout?', 'Your data stays safe in your account. Log in again anytime to restore it.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Logout', style: 'destructive', onPress: doLogout },
    ]);
  };

  const performDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    let accountDeleted = false;
    let accountDeleteError = null;
    try {
      // Delete cloud rows first (so RLS doesn't block them once we sign out).
      // profiles must be removed too — earlier this was missed and orphaned rows
      // came back on re-login from another device.
      if (user?.id) {
        await Promise.all([
          supabase.from('transactions').delete().eq('user_id', user.id),
          supabase.from('categories').delete().eq('user_id', user.id),
          supabase.from('recurring_transactions').delete().eq('user_id', user.id),
          supabase.from('user_settings').delete().eq('user_id', user.id),
          supabase.from('profiles').delete().eq('user_id', user.id),
        ]);

        // Delete the auth user via SECURITY DEFINER RPC. The anon key can't
        // touch auth.users directly, so this requires the `delete_user` SQL
        // function to be installed in Supabase (see supabase/delete_user.sql).
        const { error } = await supabase.rpc('delete_user');
        if (error) {
          accountDeleteError = error;
        } else {
          accountDeleted = true;
        }
      }
      // Wipe local data + last-user marker so next login is clean.
      await clearLocalDataTables();
      await remove(KEYS.LAST_USER_ID);
      hSuccess();
      if (accountDeleted) {
        show('Your account and all data have been deleted', { variant: 'success' });
      } else if (accountDeleteError) {
        show('Data deleted, but account could not be removed', {
          variant: 'warning',
          description: accountDeleteError.message || 'Run the delete_user SQL on Supabase.',
        });
      } else {
        show('All local data cleared', { variant: 'success' });
      }
      // Sign out and bounce to welcome.
      await signOut();
      router.replace('/(auth)/welcome');
    } catch (e) {
      hError();
      show('Could not delete data. Try again.', { variant: 'error', description: e?.message });
    } finally {
      setDeleting(false);
      setDeleteSheet(false);
      setDeleteConfirm('');
    }
  };

  const openDeleteSheet = () => {
    setDeleteConfirm('');
    setDeleteSheet(true);
  };

  const deleteConfirmsMatch =
    !!user?.email && deleteConfirm.trim().toLowerCase() === user.email.trim().toLowerCase();

  const saveBudget = async () => {
    const limit = Number(budgetInput) || 0;
    const thr = Math.min(100, Math.max(50, Number(thresholdInput) || 80));
    await updateBudget(limit, thr);
    hSuccess();
    show('Budget updated', { variant: 'success' });
    setBudgetSheet(false);
  };

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={{ paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
          <View style={{ paddingHorizontal: SPACING.xl, paddingTop: SPACING.md, paddingBottom: SPACING.lg }}>
            <Text style={TEXT_STYLES.h1}>Settings</Text>
          </View>

          {/* Account */}
          <Section>
            <View style={[styles.accountCard, SHADOWS.card]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: SPACING.lg }}>
                <View style={styles.avatar}>
                  <Text style={{ color: '#FFFFFF', fontFamily: FONT.bold, fontSize: 22 }}>
                    {(settings.name || user?.email || '?').charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1, marginLeft: SPACING.md }}>
                  <Text style={[TEXT_STYLES.h3]} numberOfLines={1}>
                    {settings.name || user?.email}
                  </Text>
                  <Text style={{ color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                    {settings.name && user?.email ? user.email : (syncStatus.lastSync ? `Last synced ${fmt(syncStatus.lastSync, "h:mm a 'on' MMM d")}` : 'Never synced')}
                  </Text>
                </View>
                <SyncIndicator compact />
              </View>

              <Button title={syncing ? 'Syncing…' : 'Force sync now'} variant="outline" onPress={onForceSync} loading={syncing} />

              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: SPACING.md }}>
                <Pressable onPress={onLogout} hitSlop={10}>
                  <Text style={{ color: COLORS.danger, fontFamily: FONT.medium, fontSize: 14 }}>Logout</Text>
                </Pressable>
              </View>
            </View>
          </Section>

          {/* Profiles — single row that opens the unified switcher (also
              used by the Home chip). Tap any profile inside to switch, tap
              "⋯" to edit, tap "Add new profile" to create another. */}
          <Section title="Profile">
            <Row
              icon={activeProfile?.icon || 'person-circle-outline'}
              label={activeProfile?.name || 'Profile'}
              value={`${profiles.length} ${profiles.length === 1 ? 'profile' : 'profiles'}`}
              onPress={() => setProfilesSheet(true)}
            />
          </Section>

          {/* Personal info */}
          <Section title="Personal info">
            <Row
              icon="person-outline"
              label="Name"
              value={settings.name || 'Not set'}
              onPress={openProfileSheet}
            />
            <Row
              icon="calendar-outline"
              label="Birth date"
              value={settings.birth_date ? fmt(settings.birth_date, 'MMM d, yyyy') : 'Not set'}
              onPress={openProfileSheet}
            />
            <Row
              icon="call-outline"
              label="Mobile"
              value={settings.mobile_number || 'Not set'}
              onPress={openProfileSheet}
            />
          </Section>

          {/* Budget */}
          <Section title="Budget">
            <Row
              icon="wallet-outline"
              label="Monthly budget"
              value={settings.monthly_budget > 0 ? formatAmount(settings.monthly_budget, settings.currency) : 'Not set'}
              onPress={() => { setBudgetInput(String(settings.monthly_budget || '')); setThresholdInput(String(settings.alert_threshold || 80)); setBudgetSheet(true); }}
            />
            <Row
              icon="notifications-outline"
              label="Alert threshold"
              value={`${settings.alert_threshold || 80}%`}
              onPress={() => { setBudgetInput(String(settings.monthly_budget || '')); setThresholdInput(String(settings.alert_threshold || 80)); setBudgetSheet(true); }}
            />
            <RowToggle
              icon="alert-outline"
              label="Budget notifications"
              value={settings.notifications_enabled !== false}
              onChange={(v) => updateSettings({ notifications_enabled: v })}
            />
          </Section>

          {/* Recurring */}
          <Section title="Recurring transactions">
            <Row
              icon="repeat-outline"
              label="Manage recurring"
              value={`${recurring.filter((r) => r.is_active).length} active`}
              onPress={() => setRecurringSheet(true)}
            />
          </Section>

          {/* Data */}
          <Section title="Data">
            <Row icon="grid-outline" label="Manage categories" onPress={() => router.push('/(tabs)/categories')} />
          </Section>

          {/* Preferences */}
          <Section title="Preferences">
            <Row
              icon="cash-outline"
              label="Currency"
              value={settings.currency || 'BDT'}
              onPress={() => setCurrencySheet(true)}
            />
            <Row
              icon="contrast-outline"
              label="Appearance"
              value={THEME_OPTIONS.find((o) => o.value === themeMode)?.label}
              onPress={() => setThemeSheet(true)}
            />
            <Row
              icon="cloud-download-outline"
              label={updateChecking ? 'Checking…' : 'Check for updates'}
              value={`v${getCurrentVersion()}`}
              onPress={onCheckUpdate}
            />
          </Section>

          <FeatureSettingsSections Section={Section} Row={Row} RowToggle={RowToggle} />

          <Section title="Backup">
            <Row icon="download-outline" label="Save a backup file" onPress={onSaveBackup} />
            <Row icon="refresh-circle-outline" label="Restore from backup" onPress={onRestoreBackup} />
          </Section>

          {/* Danger */}
          <Section title="Danger zone">
            <Row
              icon="trash-outline"
              label="Delete my data"
              danger
              onPress={openDeleteSheet}
            />
          </Section>
        </ScrollView>

        {/* Budget Sheet */}
        <Sheet visible={budgetSheet} onClose={() => setBudgetSheet(false)}>
          <SheetHeader
            title="Monthly budget"
            subtitle="Set how much you want to spend each month"
            onClose={() => setBudgetSheet(false)}
          />
          <ScrollView contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge }} keyboardShouldPersistTaps="handled">
            <Input
              label="Budget amount"
              value={budgetInput}
              onChangeText={(v) => setBudgetInput(v.replace(/[^0-9.]/g, ''))}
              keyboardType="decimal-pad"
              placeholder="0"
              variant="surface"
              leftIcon="cash-outline"
            />
            <Input
              label="Alert me at (%)"
              value={thresholdInput}
              onChangeText={(v) => setThresholdInput(v.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad"
              placeholder="80"
              variant="surface"
              leftIcon="warning-outline"
              hint="Get notified when this percent of budget is used (50–100)"
            />
            <Button title="Save" onPress={saveBudget} style={{ marginTop: SPACING.md }} />
          </ScrollView>
        </Sheet>

        {/* Recurring Sheet */}
        <Sheet visible={recurringSheet} onClose={() => setRecurringSheet(false)}>
          <SheetHeader title="Recurring" onClose={() => setRecurringSheet(false)} />
          <ScrollView contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge }}>
            {recurring.length === 0 ? (
              <Text style={{ color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14 }}>
                No recurring transactions yet. Create one when adding a transaction.
              </Text>
            ) : (
              recurring.map((r) => {
                const cat = categories.find((c) => c.id === r.category_id);
                return (
                  <View key={r.id} style={styles.recItem}>
                    <View style={[styles.recIcon, { backgroundColor: `${cat?.color || COLORS.primary}25` }]}>
                      <Ionicons name={cat?.icon || 'repeat-outline'} size={18} color={cat?.color || COLORS.primary} />
                    </View>
                    <View style={{ flex: 1, marginLeft: SPACING.md }}>
                      <Text style={{ color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 }} numberOfLines={1}>
                        {r.title || (r.type === 'income' ? 'Income' : 'Expense')}
                      </Text>
                      <Text style={{ color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 }}>
                        {formatAmount(r.amount, settings.currency)} · {r.frequency} · {r.is_active ? 'Active' : 'Paused'}
                      </Text>
                    </View>
                    <Toggle value={r.is_active} onChange={(v) => updateRecurring(r.id, { is_active: v })} />
                    <Pressable
                      onPress={() => {
                        Alert.alert('Delete recurring?', 'Existing transactions are not removed.', [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Delete', style: 'destructive', onPress: () => deleteRecurring(r.id) },
                        ]);
                      }}
                      hitSlop={10}
                      style={{ marginLeft: SPACING.md }}
                    >
                      <Ionicons name="trash-outline" size={18} color={COLORS.textMuted} />
                    </Pressable>
                  </View>
                );
              })
            )}
          </ScrollView>
        </Sheet>

        {/* Currency Sheet */}
        <Sheet visible={currencySheet} onClose={() => setCurrencySheet(false)}>
          <SheetHeader title="Currency" onClose={() => setCurrencySheet(false)} />
          <ScrollView contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
              {CURRENCY_OPTIONS.map((c) => (
                <Chip
                  key={c.code}
                  label={`${c.code} ${c.symbol}`}
                  selected={settings.currency === c.code}
                  onPress={async () => { await updateSettings({ currency: c.code }); setCurrencySheet(false); }}
                />
              ))}
            </View>
          </ScrollView>
        </Sheet>

        {/* Appearance Sheet */}
        <Sheet visible={themeSheet} onClose={() => setThemeSheet(false)}>
          <SheetHeader
            title="Appearance"
            subtitle="Light, dark, or follow your phone"
            onClose={() => setThemeSheet(false)}
          />
          <View style={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge, gap: SPACING.sm }}>
            {THEME_OPTIONS.map((o) => {
              const active = o.value === themeMode;
              return (
                <Pressable
                  key={o.value}
                  onPress={async () => {
                    setThemeSheet(false);
                    await setThemeMode(o.value);
                  }}
                  style={[styles.profileItem, active && { borderColor: COLORS.primary, backgroundColor: COLORS.tint }]}
                >
                  <View style={[styles.profileIcon, { backgroundColor: COLORS.tint, borderColor: COLORS.tintBorder }]}>
                    <Ionicons name={o.icon} size={20} color={COLORS.primary} />
                  </View>
                  <View style={{ flex: 1, marginLeft: SPACING.md }}>
                    <Text style={{ color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15 }}>{o.label}</Text>
                    <Text style={{ color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 }}>{o.hint}</Text>
                  </View>
                  <Ionicons
                    name={active ? 'checkmark-circle' : 'ellipse-outline'}
                    size={22}
                    color={active ? COLORS.primary : COLORS.textMuted}
                  />
                </Pressable>
              );
            })}
          </View>
        </Sheet>

        {/* Unified switcher — same component as the Home chip uses. */}
        <ProfileSwitcherSheet
          visible={profilesSheet}
          onClose={() => setProfilesSheet(false)}
        />

        {/* Personal info Sheet */}
        <Sheet visible={profileSheet} onClose={() => setProfileSheet(false)}>
          <SheetHeader
            title="Edit profile"
            subtitle="Personalize your account"
            onClose={() => setProfileSheet(false)}
          />
          <ScrollView contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge }} keyboardShouldPersistTaps="handled">
            <Input
              label="Name"
              value={profileName}
              onChangeText={setProfileName}
              placeholder="Your full name"
              variant="surface"
              leftIcon="person-outline"
              autoCapitalize="words"
            />

            <Pressable onPress={() => setProfileBirthOpen(true)} style={styles.profileRow}>
              <View style={styles.profileRowLeft}>
                <Ionicons name="calendar-outline" size={18} color={COLORS.textSecondary} />
                <View style={{ marginLeft: SPACING.sm }}>
                  <Text style={[TEXT_STYLES.label, { marginBottom: 2 }]}>Birth date</Text>
                  <Text style={{ color: profileBirth ? COLORS.textPrimary : COLORS.textMuted, fontFamily: FONT.medium, fontSize: 15 }}>
                    {profileBirth ? fmt(profileBirth, 'MMM d, yyyy') : 'Tap to pick'}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
            </Pressable>

            <Input
              label="Mobile number"
              value={profileMobile}
              onChangeText={setProfileMobile}
              placeholder="+880 1XXX XXXXXX"
              variant="surface"
              leftIcon="call-outline"
              keyboardType="phone-pad"
              autoCapitalize="none"
            />

            <Button title="Save profile" onPress={saveProfile} style={{ marginTop: SPACING.md }} />
          </ScrollView>

          {profileBirthOpen ? (
            Platform.OS === 'ios' ? (
              <Modal transparent animationType="fade" visible onRequestClose={() => setProfileBirthOpen(false)}>
                <Pressable style={styles.dpBackdrop} onPress={() => setProfileBirthOpen(false)} />
                <View style={styles.dpIosWrap}>
                  <DateTimePicker
                    value={profileBirth || new Date(2000, 0, 1)}
                    mode="date"
                    display="spinner"
                    maximumDate={new Date()}
                    onChange={(_, d) => d && setProfileBirth(d)}
                    themeVariant="dark"
                    textColor={COLORS.textPrimary}
                  />
                  <Button title="Done" onPress={() => setProfileBirthOpen(false)} style={{ margin: SPACING.lg }} />
                </View>
              </Modal>
            ) : (
              <DateTimePicker
                value={profileBirth || new Date(2000, 0, 1)}
                mode="date"
                display="default"
                maximumDate={new Date()}
                onChange={(event, d) => {
                  setProfileBirthOpen(false);
                  if (event.type === 'set' && d) setProfileBirth(d);
                }}
              />
            )
          ) : null}
        </Sheet>

        {/* Delete My Data Sheet */}
        <Sheet visible={deleteSheet} onClose={() => !deleting && setDeleteSheet(false)}>
          <SheetHeader title="Delete my data" onClose={() => !deleting && setDeleteSheet(false)} />
          <ScrollView contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge }} keyboardShouldPersistTaps="handled">
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'flex-start',
                backgroundColor: COLORS.expenseBg,
                borderWidth: 1,
                borderColor: COLORS.expenseBorder,
                borderRadius: RADIUS.lg,
                padding: SPACING.lg,
                marginBottom: SPACING.xl,
              }}
            >
              <Ionicons name="warning" size={20} color={COLORS.danger} style={{ marginRight: SPACING.sm, marginTop: 2 }} />
              <Text style={{ color: COLORS.textPrimary, fontFamily: FONT.regular, fontSize: 14, lineHeight: 20, flex: 1 }}>
                This will <Text style={{ fontFamily: FONT.semibold, color: COLORS.danger }}>permanently delete</Text> every transaction, category, recurring item, and setting from both the cloud and this device. The action cannot be undone.
              </Text>
            </View>

            <Text style={{ color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13, marginBottom: SPACING.sm }}>
              To confirm, type your email below:
            </Text>
            <Text style={{ color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15, marginBottom: SPACING.md }}>
              {user?.email}
            </Text>

            <Input
              value={deleteConfirm}
              onChangeText={setDeleteConfirm}
              placeholder={user?.email}
              variant="surface"
              autoCapitalize="none"
              keyboardType="email-address"
              leftIcon="mail-outline"
              editable={!deleting}
            />

            <Button
              title={deleting ? 'Deleting…' : 'Delete forever'}
              variant="danger"
              onPress={performDelete}
              loading={deleting}
              disabled={!deleteConfirmsMatch || deleting}
              style={{ marginTop: SPACING.md }}
            />
            <Button
              title="Cancel"
              variant="ghost"
              onPress={() => !deleting && setDeleteSheet(false)}
              style={{ marginTop: SPACING.sm }}
              disabled={deleting}
            />
          </ScrollView>
        </Sheet>

        <UpdateModal
          visible={updateModalOpen}
          current={updateInfo?.current}
          latest={updateInfo?.latest}
          releaseNotes={updateInfo?.releaseNotes}
          mandatory={updateInfo?.mandatory}
          sha256={updateInfo?.sha256}
          downloading={updateDownloading}
          onUpdate={onStartUpdate}
          onClose={() => setUpdateModalOpen(false)}
        />
      </SafeAreaView>
    </GradientBackground>
  );
}

const Section = ({ title, children }) => (
  <View style={{ marginTop: SPACING.lg, paddingHorizontal: SPACING.xl }}>
    {title ? <Text style={[TEXT_STYLES.label, { marginBottom: SPACING.sm }]}>{title}</Text> : null}
    <View style={{
      backgroundColor: COLORS.surface,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: COLORS.border,
      overflow: 'hidden',
    }}>
      {children}
    </View>
  </View>
);

const Row = ({ icon, label, value, onPress, danger }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={value ? `${label}, ${value}` : label}
    onPress={onPress}
    android_ripple={{ color: COLORS.shimmer }}
    style={({ pressed }) => [styles.row, pressed && { backgroundColor: COLORS.surfacePressed }]}
  >
    <CategoryIcon name={icon} color={danger ? COLORS.danger : COLORS.primary} size={38} />
    <Text style={[{ flex: 1, marginLeft: SPACING.md, color: danger ? COLORS.danger : COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 }]}>
      {label}
    </Text>
    {value ? (
      <Text style={{ color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13, marginRight: SPACING.sm }} numberOfLines={1}>
        {value}
      </Text>
    ) : null}
    {onPress ? <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} /> : null}
  </Pressable>
);

const RowToggle = ({ icon, label, value, onChange }) => (
  <View style={styles.row}>
    <CategoryIcon name={icon} color={COLORS.primary} size={38} />
    <Text style={[{ flex: 1, marginLeft: SPACING.md, color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 }]}>{label}</Text>
    <Toggle value={value} onChange={onChange} />
  </View>
);

const styles = themedStyles(() => ({
  accountCard: {
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
  },
  avatar: {
    width: 54, height: 54, borderRadius: 19,
    backgroundColor: COLORS.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    minHeight: 62,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  rowIcon: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center',
    marginRight: SPACING.md,
  },
  recItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  recIcon: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: 14,
    marginBottom: SPACING.lg,
  },
  profileRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dpBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: COLORS.overlay },
  dpIosWrap: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    backgroundColor: COLORS.surfaceElevated,
    borderTopLeftRadius: RADIUS.xxl,
    borderTopRightRadius: RADIUS.xxl,
    paddingTop: SPACING.lg,
  },
  profileItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  profileIcon: {
    width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1,
  },
}));
