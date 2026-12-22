import React, { useRef, useState } from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT, SPACING, themedStyles } from '../../../constants/theme';
import { optionalAmount } from '../../../lib/tools/bazar';
import { logError } from '../../../lib/log';

// The add row that stays on screen: type, press return, type the next one.
const QuickAdd = ({ onAdd }) => {
  const [name, setName] = useState('');
  const [qty, setQty] = useState('');
  const [price, setPrice] = useState('');
  const [error, setError] = useState('');
  const nameRef = useRef(null);

  const submit = async () => {
    const title = name.trim();
    if (!title) { setError('Write what to buy'); return; }
    const amount = optionalAmount(price);
    if (!amount.ok) { setError('Enter a valid price'); return; }
    const typed = { name, qty, price };
    // Clear at once so the next item can be typed while this one saves.
    setName('');
    setQty('');
    setPrice('');
    setError('');
    nameRef.current?.focus();
    try {
      await onAdd({ title, qty: qty.trim(), price_minor: amount.minor });
    } catch (e) {
      logError('bazar.add', e);
      setName(typed.name);
      setQty(typed.qty);
      setPrice(typed.price);
      setError('Could not save');
    }
  };

  const field = (props) => (
    <TextInput
      placeholderTextColor={COLORS.textMuted}
      selectionColor={COLORS.primary}
      submitBehavior="submit"
      returnKeyType="done"
      onSubmitEditing={submit}
      {...props}
      style={[styles.input, props.style]}
    />
  );

  return (
    <View style={styles.card}>
      {field({ ref: nameRef, value: name, onChangeText: setName, placeholder: 'Add an item', accessibilityLabel: 'Item name' })}
      <View style={styles.row}>
        {field({ value: qty, onChangeText: setQty, placeholder: 'Quantity', accessibilityLabel: 'Quantity', style: styles.half })}
        {field({ value: price, onChangeText: setPrice, placeholder: 'Price', accessibilityLabel: 'Price', keyboardType: 'decimal-pad', style: styles.half })}
        <Pressable accessibilityRole="button" accessibilityLabel="Add item" onPress={submit} style={styles.add}>
          <Ionicons name="add" size={24} color={COLORS.textOnPrimary} />
        </Pressable>
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
};

const styles = themedStyles(() => ({
  card: {
    backgroundColor: COLORS.surface, borderRadius: 24, borderWidth: 1, borderColor: COLORS.border,
    padding: SPACING.md, marginBottom: SPACING.lg,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginTop: SPACING.sm },
  input: {
    minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.bgElevated,
    color: COLORS.textPrimary, fontFamily: FONT.regular, fontSize: 16, paddingHorizontal: SPACING.md,
  },
  half: { flex: 1, minWidth: 0 },
  add: { width: 48, height: 48, borderRadius: 14, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  error: { color: COLORS.danger, fontFamily: FONT.medium, fontSize: 13, marginTop: SPACING.sm },
}));

export default QuickAdd;
