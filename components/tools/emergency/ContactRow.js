import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT, SPACING, themedStyles } from '../../../constants/theme';

// Tap the row to call; the pencil edits. Two separate buttons so screen
// readers can reach both.
export default function ContactRow({ contact, onCall, onEdit }) {
  const who = contact.relation ? `${contact.name}, ${contact.relation}` : contact.name;
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Call ${who}, ${contact.phone}`}
        onPress={onCall}
        style={({ pressed }) => [styles.main, pressed && { backgroundColor: COLORS.surfacePressed }]}
      >
        <Ionicons name="call-outline" size={20} color={COLORS.primary} />
        <View style={{ flex: 1, marginLeft: SPACING.md }}>
          <Text style={styles.name} numberOfLines={2}>{who}</Text>
          <Text style={styles.phone}>{contact.phone}</Text>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${contact.name}`} onPress={onEdit} style={styles.edit}>
        <Ionicons name="create-outline" size={20} color={COLORS.textSecondary} />
      </Pressable>
    </View>
  );
}

const styles = themedStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: 1, borderBottomColor: COLORS.border },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 62, paddingLeft: SPACING.lg, paddingVertical: SPACING.md },
  name: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 },
  phone: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13, marginTop: 2 },
  edit: { width: 56, alignItems: 'center', justifyContent: 'center' },
}));
