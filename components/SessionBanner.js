import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { COLORS, FONT, RADIUS, SPACING, themedStyles } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useSyncState } from '../context/data/DataProvider';

// Shown when the server session is gone (revoked / refresh token expired).
// Nothing is lost — data is still on the device — but changes can't sync
// until the person signs in again. Signing back in as the same account keeps
// their local data (see restoreAfterLogin).
const SessionBanner = () => {
  const router = useRouter();
  const { sessionExpired } = useAuth();
  const { phase, pending } = useSyncState();
  // Either the auth layer lost the session or the sync engine could not refresh it.
  if (!sessionExpired && phase !== 'session_expired') return null;

  return (
    <Pressable onPress={() => router.push('/(auth)/welcome')} style={styles.wrap}>
      <Ionicons name="lock-closed-outline" size={18} color={COLORS.warning} style={{ marginRight: SPACING.sm }} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Session expired</Text>
        <Text style={styles.sub}>{pending > 0 ? `${pending} change${pending === 1 ? '' : 's'} waiting to upload. ` : ''}Sign in again to keep syncing. Your data is safe on this device.</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
    </Pressable>
  );
};

const styles = themedStyles(() => ({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: SPACING.xl,
    marginBottom: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: `${COLORS.warning}55`,
    backgroundColor: `${COLORS.warning}14`,
  },
  title: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 13 },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
}));

export default SessionBanner;
