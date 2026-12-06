import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, FONT, RADIUS, SPACING, themedStyles } from '../constants/theme';
import GradientBackground from '../components/GradientBackground';
import Button from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/Toast';
import { fullSync, getQueueSize, getLastSyncError, getRefreshError, subscribeSync } from '../lib/syncManager';
import { saveBackupToDevice } from '../lib/backup';
import { checkForUpdate, startUpdateDownload } from '../lib/updates';
import { hSuccess, hError } from '../utils/haptics';

// Walks the user through the one-time reinstall that the new signing key
// requires: get every change into the cloud, keep a backup, download the new
// APK, uninstall, install. Uninstalling wipes the app's local data, so the
// download/uninstall steps stay locked until nothing is waiting to upload.
export default function PrepareV2() {
  const router = useRouter();
  const { show } = useToast();
  const { hasActiveSession } = useAuth();
  const [pending, setPending] = useState(null);
  const [syncError, setSyncError] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [backup, setBackup] = useState(null);
  const [savingBackup, setSavingBackup] = useState(false);
  const [update, setUpdate] = useState(null);
  const [downloading, setDownloading] = useState(false);

  const refreshStatus = useCallback(async () => {
    setPending(await getQueueSize());
    const err = getRefreshError() || getLastSyncError();
    setSyncError(err ? err.message || 'Sync problem' : null);
  }, []);

  useEffect(() => {
    refreshStatus();
    const unsub = subscribeSync(() => { refreshStatus(); });
    checkForUpdate().then(setUpdate).catch(() => {});
    return unsub;
  }, [refreshStatus]);

  const onSync = async () => {
    setSyncing(true);
    try {
      await fullSync();
    } catch (e) {
      console.warn('[prepare-v2] sync failed:', e?.message);
    } finally {
      setSyncing(false);
      await refreshStatus();
    }
  };

  const onBackup = async () => {
    setSavingBackup(true);
    const r = await saveBackupToDevice();
    setSavingBackup(false);
    if (r.ok) {
      hSuccess();
      setBackup(r);
      show('Backup saved', { variant: 'success', description: `${r.counts.transactions} transactions` });
    } else if (r.reason !== 'cancelled') {
      hError();
      show('Could not save the backup', { variant: 'error', description: r.error });
    }
  };

  const onDownload = async () => {
    if (!update?.apkUrl) {
      hError();
      show('Download link is not available yet', { variant: 'error' });
      return;
    }
    setDownloading(true);
    try {
      await startUpdateDownload(update.apkUrl);
    } catch (e) {
      hError();
      show('Could not open the download', { variant: 'error', description: e?.message });
    } finally {
      setDownloading(false);
    }
  };

  const synced = pending === 0 && !syncError;
  const target = update?.latest ? `v${update.latest}` : 'the new version';

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={24} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={styles.title}>Update to {target}</Text>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.lead}>
            This update is signed with a new security key, so Android needs you to uninstall MoneyMate first and install the new version. Your data comes back from the cloud when you sign in. Follow the steps in order.
          </Text>

          <Step n={1} done={synced} title="Upload everything to the cloud">
            <Text style={styles.line}>
              {pending === null ? 'Checking…' : pending === 0 ? 'Nothing is waiting to upload.' : `${pending} change${pending === 1 ? '' : 's'} waiting to upload.`}
            </Text>
            {syncError ? <Text style={styles.error}>{syncError}</Text> : null}
            {!hasActiveSession ? (
              <Button title="Sign in again" variant="outline" size="md" onPress={() => router.push('/(auth)/welcome')} style={styles.btn} />
            ) : null}
            <Button title={syncing ? 'Syncing…' : 'Sync now'} size="md" onPress={onSync} loading={syncing} style={styles.btn} />
          </Step>

          <Step n={2} done={!!backup} title="Save a backup (recommended)">
            <Text style={styles.line}>A file with all your data, kept outside the app. Store it somewhere safe such as Downloads or Drive.</Text>
            <Button title={backup ? 'Save another copy' : 'Save backup'} variant="outline" size="md" onPress={onBackup} loading={savingBackup} style={styles.btn} />
          </Step>

          <Step n={3} locked={!synced} title="Download the new version">
            <Text style={styles.line}>Download it now, but do not install it yet. The file is saved in your Downloads.</Text>
            <Button title="Download" size="md" onPress={onDownload} loading={downloading} disabled={!synced} style={styles.btn} />
          </Step>

          <Step n={4} locked={!synced} title="Uninstall MoneyMate">
            <Text style={styles.line}>Long-press the MoneyMate icon, then Uninstall. Only do this when step 1 shows nothing waiting.</Text>
          </Step>

          <Step n={5} locked={!synced} title="Install the downloaded file and sign in">
            <Text style={styles.line}>Open the downloaded file, install it, then sign in with the same Google account. Your transactions are restored automatically.</Text>
          </Step>
        </ScrollView>
      </SafeAreaView>
    </GradientBackground>
  );
}

const Step = ({ n, title, done, locked, children }) => (
  <View style={[styles.step, locked && { opacity: 0.5 }]}>
    <View style={[styles.badge, done && { backgroundColor: COLORS.success, borderColor: COLORS.success }]}>
      {done ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : <Text style={styles.badgeText}>{n}</Text>}
    </View>
    <View style={{ flex: 1 }}>
      <Text style={styles.stepTitle}>{title}</Text>
      {children}
    </View>
  </View>
);

const styles = themedStyles(() => ({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.xl, paddingVertical: SPACING.md },
  title: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 20, marginLeft: SPACING.sm },
  body: { padding: SPACING.xl, paddingBottom: 48 },
  lead: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14, lineHeight: 21, marginBottom: SPACING.xl },
  step: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
  },
  badge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md,
  },
  badgeText: { color: COLORS.textSecondary, fontFamily: FONT.semibold, fontSize: 13 },
  stepTitle: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15, marginBottom: 4 },
  line: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13, lineHeight: 19 },
  error: { color: COLORS.danger, fontFamily: FONT.medium, fontSize: 12, marginTop: 6 },
  btn: { marginTop: SPACING.md },
}));
