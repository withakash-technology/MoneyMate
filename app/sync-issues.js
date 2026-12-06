import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, FONT, RADIUS, SPACING, themedStyles } from '../constants/theme';
import GradientBackground from '../components/GradientBackground';
import Button from '../components/ui/Button';
import { useToast } from '../components/ui/Toast';
import { useSyncState } from '../context/data/DataProvider';
import { getDb } from '../lib/db/expo';
import { listDead } from '../lib/sync/outbox';
import { getEngine } from '../lib/sync';
import { logError } from '../lib/log';

const LABELS = {
  transactions: 'Transaction',
  categories: 'Category',
  recurring_transactions: 'Recurring rule',
  profiles: 'Profile',
  user_settings: 'Settings',
};

const describe = (e) => {
  const p = e.payload || {};
  return p.title || p.name || LABELS[e.table_name] || e.table_name;
};

// Changes the app could not upload and will not retry on its own. Each can be
// retried (after the cause is fixed) or discarded (drops the change and
// restores the cloud's version).
export default function SyncIssues() {
  const router = useRouter();
  const { show } = useToast();
  const sync = useSyncState();
  const [entries, setEntries] = useState([]);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    try {
      setEntries(await listDead(await getDb()));
    } catch (e) {
      logError('sync-issues.load', e);
    }
  }, []);

  useEffect(() => { load(); }, [load, sync.dead, sync.pending]);

  const onRetry = async (entry) => {
    setBusy(entry.seq);
    try {
      await (await getEngine()).retry(entry.seq);
    } catch (e) {
      logError('sync-issues.retry', e);
      show('Retry failed', { variant: 'error' });
    } finally {
      setBusy(null);
      load();
    }
  };

  const onDiscard = async (entry) => {
    setBusy(entry.seq);
    try {
      await (await getEngine()).discard(entry);
      show('Change discarded', { variant: 'success' });
    } catch (e) {
      logError('sync-issues.discard', e);
      show('Could not discard', { variant: 'error' });
    } finally {
      setBusy(null);
      load();
    }
  };

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={24} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={styles.title}>Sync issues</Text>
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          {entries.length === 0 ? (
            <Text style={styles.empty}>Everything is syncing normally.</Text>
          ) : (
            <Text style={styles.lead}>
              These changes could not be uploaded. Retry once the problem is fixed, or discard a change to go back to the version in your account.
            </Text>
          )}
          {entries.map((e) => (
            <View key={e.seq} style={styles.card}>
              <Text style={styles.name}>{describe(e)}</Text>
              <Text style={styles.meta}>
                {LABELS[e.table_name] || e.table_name} · {e.op === 'delete' ? 'delete' : 'save'} · {e.attempts} attempt{e.attempts === 1 ? '' : 's'}
              </Text>
              {e.last_error ? <Text style={styles.error}>{e.last_error}</Text> : null}
              <View style={styles.row}>
                <Button title="Retry" size="sm" fullWidth={false} onPress={() => onRetry(e)} loading={busy === e.seq} style={{ marginRight: SPACING.sm }} />
                <Button title="Discard" size="sm" variant="outline" fullWidth={false} onPress={() => onDiscard(e)} disabled={busy === e.seq} />
              </View>
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </GradientBackground>
  );
}

const styles = themedStyles(() => ({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.xl, paddingVertical: SPACING.md },
  title: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 20, marginLeft: SPACING.sm },
  body: { padding: SPACING.xl, paddingBottom: 48 },
  lead: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14, lineHeight: 21, marginBottom: SPACING.lg },
  empty: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14, textAlign: 'center', marginTop: SPACING.xxl },
  card: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, borderWidth: 1, borderColor: COLORS.border, padding: SPACING.lg, marginBottom: SPACING.md },
  name: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15 },
  meta: { color: COLORS.textMuted, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
  error: { color: COLORS.danger, fontFamily: FONT.regular, fontSize: 12, marginTop: 6 },
  row: { flexDirection: 'row', marginTop: SPACING.md },
}));
