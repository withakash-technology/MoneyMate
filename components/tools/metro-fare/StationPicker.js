import React from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Sheet from '../../ui/Sheet';
import SheetHeader from '../../ui/SheetHeader';
import { ItemRow } from '../ToolKit';
import { STATIONS } from '../../../lib/tools/metro-fare';
import { COLORS, FONT, SPACING, TEXT_STYLES, themedStyles } from '../../../constants/theme';

// A From / To box. Tapping it opens the station list.
export const StationField = ({ label, stationId, onPress }) => {
  const name = STATIONS.find((s) => s.id === stationId)?.name;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} station, ${name}`} onPress={onPress} style={styles.field}>
      <View style={{ flex: 1 }}>
        <Text style={TEXT_STYLES.caption}>{label}</Text>
        <Text style={styles.name}>{name}</Text>
      </View>
      <Ionicons name="chevron-down" size={18} color={COLORS.textMuted} />
    </Pressable>
  );
};

export const StationSheet = ({ visible, title, selected, onSelect, onClose }) => (
  <Sheet visible={visible} onClose={onClose}>
    <SheetHeader title={title} onClose={onClose} />
    <ScrollView>
      {STATIONS.map((s) => (
        <ItemRow
          key={s.id}
          title={s.name}
          onPress={() => onSelect(s.id)}
          right={s.id === selected ? <Ionicons name="checkmark" size={20} color={COLORS.primary} /> : null}
        />
      ))}
    </ScrollView>
  </Sheet>
);

const styles = themedStyles(() => ({
  field: {
    flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm,
    borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface,
  },
  name: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 16, marginTop: 2 },
}));
