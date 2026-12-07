import React, { useState } from 'react';
import { ScrollView, View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { COLORS, FONT, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import PageHeader from '../../components/ui/PageHeader';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import DateTimePicker from '../../components/ui/DateTimePicker';
import { useData } from '../../context/data/DataProvider';
import { useToast } from '../../components/ui/Toast';
import { fmt } from '../../utils/date';
import { hSuccess, hError } from '../../utils/haptics';

export default function ProfilePage() {
  const router = useRouter();
  const { settings, updateSettings } = useData();
  const { show } = useToast();
  const [name, setName] = useState(settings.name || '');
  const [mobile, setMobile] = useState(settings.mobile_number || '');
  const [birth, setBirth] = useState(settings.birth_date ? new Date(settings.birth_date) : null);
  const [birthOpen, setBirthOpen] = useState(false);

  const save = async () => {
    try {
      await updateSettings({
        name: name.trim() || null,
        mobile_number: mobile.trim() || null,
        birth_date: birth ? birth.toISOString().slice(0, 10) : null,
      });
      hSuccess();
      show('Profile saved', { variant: 'success' });
      router.back();
    } catch (e) {
      hError();
      show('Could not save profile', { variant: 'error', description: e?.message });
    }
  };

  const onBirthChange = (event, date) => {
    setBirthOpen(false);
    if (event?.type === 'dismissed' || !date) return;
    setBirth(date);
  };

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }}>
        <PageHeader title="Edit profile" />
        <ScrollView contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge }} keyboardShouldPersistTaps="handled">
          <Input
            label="Name"
            value={name}
            onChangeText={setName}
            placeholder="Your full name"
            variant="surface"
            leftIcon="person-outline"
            autoCapitalize="words"
          />

          <Pressable onPress={() => setBirthOpen(true)} style={styles.row}>
            <View style={styles.rowLeft}>
              <Ionicons name="calendar-outline" size={18} color={COLORS.textSecondary} />
              <View style={{ marginLeft: SPACING.sm }}>
                <Text style={[TEXT_STYLES.label, { marginBottom: 2 }]}>Birth date</Text>
                <Text style={{ color: birth ? COLORS.textPrimary : COLORS.textMuted, fontFamily: FONT.medium, fontSize: 15 }}>
                  {birth ? fmt(birth, 'MMM d, yyyy') : 'Tap to pick'}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
          </Pressable>

          <Input
            label="Mobile number"
            value={mobile}
            onChangeText={setMobile}
            placeholder="+880 1XXX XXXXXX"
            variant="surface"
            leftIcon="call-outline"
            keyboardType="phone-pad"
            autoCapitalize="none"
          />

          <Button title="Save profile" onPress={save} style={{ marginTop: SPACING.md }} />
        </ScrollView>

        {birthOpen ? (
          <DateTimePicker value={birth || new Date(2000, 0, 1)} mode="date" onChange={onBirthChange} />
        ) : null}
      </SafeAreaView>
    </GradientBackground>
  );
}

const styles = themedStyles(() => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
}));
