import { Alert } from '../../lib/alert';
import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Share } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, FONT, RADIUS, SHADOWS, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import SyncIndicator from '../../components/SyncIndicator';
import CategoryIcon from '../../components/ui/CategoryIcon';
import Button from '../../components/ui/Button';
import { Section, Row, RowToggle } from '../../components/settings/rows';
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

          {/* Profile card: who you are, plus everything tied to your profile */}
          <Section>
            <View style={[styles.accountCard, SHADOWS.card]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit your details"
                onPress={() => router.push('/settings/profile')}
                style={({ pressed }) => [styles.accountHead, pressed && { opacity: 0.7 }]}
              >
                <View style={styles.avatar}>
                  <Text style={{ color: '#FFFFFF', fontFamily: FONT.bold, fontSize: 22 }}>
                    {(settings.name || user?.email || '?').charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1, marginLeft: SPACING.md }}>
                  <Text style={[TEXT_STYLES.h3]} numberOfLines={1}>
                    {settings.name || 'Add your name'}
                  </Text>
                  <Text style={styles.accountSub} numberOfLines={1}>{user?.email}</Text>
                  <Text style={styles.accountSub} numberOfLines={1}>
                    {syncStatus.lastSync ? `Synced ${fmt(syncStatus.lastSync, "h:mm a, MMM d")}` : 'Not synced yet'}
                  </Text>
                </View>
                <SyncIndicator compact />
              </Pressable>

              <View style={styles.links}>
                <CardLink icon="people-outline" label="Profiles" value={`${profiles.length} · ${activeProfile?.name || ''}`} onPress={() => router.push('/settings/profiles')} />
                <CardLink icon="wallet-outline" label="Budget" value={settings.monthly_budget > 0 ? formatAmount(settings.monthly_budget, settings.currency) : 'Not set'} onPress={() => router.push('/settings/budget')} />
                <CardLink icon="alarm-outline" label="Reminders" onPress={() => router.push('/settings/reminders')} />
                <CardLink icon="grid-outline" label="Categories" onPress={() => router.push('/settings/categories')} />
                <CardLink icon="repeat-outline" label="Recurring bills" value={`${recurring.filter((r) => r.is_active).length} active`} onPress={() => router.push('/bills')} />
              </View>

              <Button title={syncing ? 'Syncing…' : 'Sync now'} variant="outline" onPress={onForceSync} loading={syncing} />

              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: SPACING.md }}>
                <Pressable onPress={onLogout} hitSlop={10}>
                  <Text style={{ color: COLORS.danger, fontFamily: FONT.medium, fontSize: 14 }}>Log out</Text>
                </Pressable>
              </View>
            </View>
          </Section>

          {/* Preferences */}
          <Section title="Preferences">
            <RowToggle
              icon="alert-outline"
              label="Budget notifications"
              value={settings.notifications_enabled !== false}
              onChange={(v) => updateSettings({ notifications_enabled: v })}
            />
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
          <Section title="Delete data">
            <Row
              icon="trash-outline"
              label="Delete my data"
              danger
              onPress={() => router.push('/settings/delete-data')}
            />
          </Section>
        </ScrollView>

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

// A link inside the profile card: same look as a Row, without its own border.
const CardLink = ({ icon, label, value, onPress }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={value ? `${label}, ${value}` : label}
    onPress={onPress}
    android_ripple={{ color: COLORS.shimmer }}
    style={({ pressed }) => [styles.link, pressed && { backgroundColor: COLORS.surfacePressed }]}
  >
    <CategoryIcon name={icon} color={COLORS.primary} size={34} />
    <Text style={styles.linkLabel}>{label}</Text>
    {value ? <Text style={styles.linkValue} numberOfLines={1}>{value}</Text> : null}
    <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
  </Pressable>
);

const styles = themedStyles(() => ({
  accountHead: { flexDirection: 'row', alignItems: 'center', marginBottom: SPACING.lg },
  links: { borderTopWidth: 1, borderTopColor: COLORS.border, marginBottom: SPACING.md },
  link: { flexDirection: 'row', alignItems: 'center', minHeight: 54, borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingRight: SPACING.xs },
  linkLabel: { flex: 1, marginLeft: SPACING.md, color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 },
  linkValue: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13, marginRight: SPACING.sm, maxWidth: 150 },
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
  accountSub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
}));
