import React from 'react';
import { View, Text, ActivityIndicator, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { COLORS, FONT, RADIUS, SPACING } from '../constants/theme';
import { useSyncState } from '../context/data/DataProvider';

// Reads only the sync state, so it does not re-render when data changes.
const SyncIndicator = ({ compact = false }) => {
  const router = useRouter();
  const { phase, pending, dead } = useSyncState();

  let label = 'Synced';
  let color = COLORS.success;
  let icon = 'checkmark-circle';
  let onPress = null;

  if (phase === 'session_expired') {
    label = 'Sign in to sync';
    color = COLORS.warning;
    icon = 'lock-closed';
  } else if (phase === 'offline') {
    label = pending > 0 ? `Offline · ${pending} pending` : 'Offline';
    color = COLORS.warning;
    icon = 'cloud-offline';
  } else if (dead > 0) {
    label = `${dead} need attention`;
    color = COLORS.danger;
    icon = 'alert-circle';
    onPress = () => router.push('/sync-issues');
  } else if (phase === 'syncing') {
    label = 'Syncing';
    color = COLORS.primary;
    icon = null;
  } else if (pending > 0) {
    label = `${pending} pending`;
    color = COLORS.warning;
    icon = 'time';
  }

  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.surface,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: RADIUS.full,
        paddingHorizontal: SPACING.md,
        paddingVertical: 6,
      }}
    >
      {icon ? (
        <Ionicons name={icon} size={12} color={color} style={{ marginRight: compact ? 0 : 6 }} />
      ) : (
        <ActivityIndicator size="small" color={color} style={{ marginRight: compact ? 0 : 6, transform: [{ scale: 0.7 }] }} />
      )}
      {!compact ? (
        <Text style={{ color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 11 }}>{label}</Text>
      ) : null}
    </Pressable>
  );
};

export default SyncIndicator;
