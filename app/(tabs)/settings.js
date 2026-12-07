import { Alert } from '../../lib/alert';
import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Share } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, FONT, RADIUS, SHADOWS, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import SyncIndicator from '../../components/SyncIndicator';
import ProfileSwitcherSheet from '../../components/profiles/ProfileSwitcherSheet';
import CategoryIcon from '../../components/ui/CategoryIcon';
import Button from '../../components/ui/Button';
import Toggle from '../../components/ui/Toggle';
import { useAuth } from '../../context/AuthContext';
import { useData } from '../../context/data/DataProvider';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../components/ui/Toast';
import { getEngine, syncNow } from '../../lib/sync';
import { logError } from '../../lib/log';
import { FeatureSettingsSections } from '../../components/settings/featureSections';
import { formatAmount } from '../../utils/currency';
import { fmt } from '../../utils/date';
import { hSuccess, hError } from '../../utils/haptics';
import { checkForUpdate, startUpdateDownload, getCurrentVersion } from '../../lib/updates';
import UpdateModal from '../../components/UpdateModal';

export default function Settings() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const {
    transactions, categories, recurring, settings, syncStatus,
    updateBudget, updateSettings, deleteRecurring, updateRecurring,
    profiles, activeProfile,
  } = useData();
  const { show } = useToast();
  const { mode: themeMode, setMode: setThemeMode } = useTheme();

  const [profilesSheet, setProfilesSheet] = useState(false);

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

  const [syncing, setSyncing] = useState(false);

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
              onPress={() => router.push('/settings/profile')}
            />
            <Row
              icon="calendar-outline"
              label="Birth date"
              value={settings.birth_date ? fmt(settings.birth_date, 'MMM d, yyyy') : 'Not set'}
              onPress={() => router.push('/settings/profile')}
            />
            <Row
              icon="call-outline"
              label="Mobile"
              value={settings.mobile_number || 'Not set'}
              onPress={() => router.push('/settings/profile')}
            />
          </Section>

          {/* Budget */}
          <Section title="Budget">
            <Row
              icon="wallet-outline"
              label="Monthly budget"
              value={settings.monthly_budget > 0 ? formatAmount(settings.monthly_budget, settings.currency) : 'Not set'}
              onPress={() => router.push('/settings/budget')}
            />
            <Row
              icon="notifications-outline"
              label="Alert threshold"
              value={`${settings.alert_threshold || 80}%`}
              onPress={() => router.push('/settings/budget')}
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
              onPress={() => router.push('/bills')}
            />
          </Section>

          {/* Data */}
          <Section title="Data">
            <Row icon="grid-outline" label="Manage categories" onPress={() => router.push('/settings/categories')} />
          </Section>

          {/* Preferences */}
          <Section title="Preferences">
            <Row
              icon="cash-outline"
              label="Currency"
              value={settings.currency || 'BDT'}
              onPress={() => router.push('/settings/currency')}
            />
            <Row
              icon="contrast-outline"
              label="Appearance"
              value={themeMode === 'dark' ? 'Dark' : themeMode === 'light' ? 'Light' : 'System'}
              onPress={() => router.push('/settings/appearance')}
            />
            <Row
              icon="cloud-download-outline"
              label={updateChecking ? 'Checking…' : 'Check for updates'}
              value={`v${getCurrentVersion()}`}
              onPress={onCheckUpdate}
            />
          </Section>

          <FeatureSettingsSections Section={Section} Row={Row} RowToggle={RowToggle} />

          {/* Danger */}
          <Section title="Danger zone">
            <Row
              icon="trash-outline"
              label="Delete my data"
              danger
              onPress={() => router.push('/settings/delete-data')}
            />
          </Section>
        </ScrollView>

        {/* Unified switcher — same component as the Home chip uses. */}
        <ProfileSwitcherSheet
          visible={profilesSheet}
          onClose={() => setProfilesSheet(false)}
        />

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
