import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Sheet from '../../ui/Sheet';
import SheetHeader from '../../ui/SheetHeader';
import Input from '../../ui/Input';
import { DISTRICTS } from '../../../lib/tools/namaz-districts';
import { COLORS, FONT, SPACING, themedStyles } from '../../../constants/theme';

export default function DistrictSheet({ visible, selected, onClose, onPick }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const list = q ? DISTRICTS.filter((d) => d.name.toLowerCase().includes(q)) : DISTRICTS;
  const close = () => { setQuery(''); onClose(); };

  return (
    <Sheet visible={visible} onClose={close}>
      <SheetHeader title="Choose district" onClose={close} />
      <View style={{ paddingHorizontal: SPACING.xl }}>
        <Input variant="surface" value={query} onChangeText={setQuery} placeholder="Search district" leftIcon="search-outline" />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: SPACING.xl }}>
        {list.map((d) => (
          <Pressable
            key={d.name}
            accessibilityRole="button"
            accessibilityState={{ selected: d.name === selected }}
            onPress={() => { onPick(d.name); close(); }}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: COLORS.surfacePressed }]}
          >
            <Text style={styles.name}>{d.name}</Text>
            {d.name === selected ? <Ionicons name="checkmark" size={20} color={COLORS.primary} /> : null}
          </Pressable>
        ))}
        {!list.length ? <Text style={styles.none}>No district with that name</Text> : null}
      </ScrollView>
    </Sheet>
  );
}

const styles = themedStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, paddingHorizontal: SPACING.xl },
  name: { color: COLORS.textPrimary, fontFamily: FONT.regular, fontSize: 16 },
  none: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14, paddingHorizontal: SPACING.xl },
}));
