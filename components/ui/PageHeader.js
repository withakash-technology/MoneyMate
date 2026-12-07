import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { COLORS, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';

// Top bar for full-page screens (back arrow + title). Same look as the
// Bills & subscriptions page so every settings page feels the same.
const PageHeader = ({ title, right = null, onBack }) => {
  const router = useRouter();
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack || (() => router.back())} hitSlop={12} accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={26} color={COLORS.textPrimary} />
      </Pressable>
      <Text style={[TEXT_STYLES.h2, { flex: 1, marginLeft: SPACING.sm }]} numberOfLines={1}>{title}</Text>
      {right}
    </View>
  );
};

const styles = themedStyles(() => ({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md },
}));

export default PageHeader;
