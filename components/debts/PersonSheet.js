import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import Sheet from '../ui/Sheet';
import SheetHeader from '../ui/SheetHeader';
import Input from '../ui/Input';
import Button from '../ui/Button';
import { COLORS, FONT, SPACING, themedStyles } from '../../constants/theme';
import { logError } from '../../lib/log';

// Add or edit a person (name + optional phone for the WhatsApp reminder).
const PersonSheet = ({ visible, person, onClose, onSubmit }) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(person?.name || '');
    setPhone(person?.phone || '');
    setError('');
  }, [visible, person]);

  const submit = async () => {
    if (!name.trim()) { setError('Enter a name'); return; }
    setBusy(true);
    try {
      await onSubmit({ name: name.trim(), phone: phone.trim() });
      onClose();
    } catch (e) {
      logError('PersonSheet.submit', e);
      setError('Could not save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetHeader title={person ? 'Edit person' : 'Add person'} onClose={onClose} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.lg }}>
        <Input label="Name" value={name} onChangeText={(t) => { setName(t); setError(''); }} autoCapitalize="words" variant="surface" />
        <View style={{ height: SPACING.md }} />
        <Input label="Phone (optional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="01XXXXXXXXX" variant="surface" />
        {error ? <Text style={{ color: COLORS.danger, fontFamily: FONT.medium, fontSize: 13, marginTop: SPACING.md }}>{error}</Text> : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button title={person ? 'Save changes' : 'Add person'} onPress={submit} loading={busy} disabled={busy} />
      </View>
    </Sheet>
  );
};

const styles = themedStyles(() => ({
  footer: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
}));

export default PersonSheet;
