import React, { useState } from 'react';
import { ScrollView, View, Text, Pressable } from 'react-native';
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
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { fmt } from '../../utils/date';
import { hSuccess, hError } from '../../utils/haptics';

export default function ProfilePage() {
  const router = useRouter();
  const { user } = useAuth();
  const { settings, updateSettings } = useData();
  const { show } = useToast();
  const [name, setName] = useState(settings.name || '');
  const [mobile, setMobile] = useState(settings.mobile_number || '');
  const [birth, setBirth] = useState(settings.birth_date ? new Date(settings.birth_date) : null);
  const [birthOpen, setBirthOpen] = useState(false);

  const birthText = birth ? birth.toISOString().slice(0, 10) : null;
  const changed = name.trim() !== (settings.name || '')
    || mobile.trim() !== (settings.mobile_number || '')
    || birthText !== (settings.birth_date ? String(settings.birth_date).slice(0, 10) : null);

  const save = async () => {
    try {
      await updateSettings({
        name: name.trim() || null,
        mobile_number: mobile.trim() || null,
        birth_date: birthText,
      });
      hSuccess();
      show('Details saved', { variant: 'success' });
      router.back();
    } catch (e) {
      hError();
      show('Could not save your details', { variant: 'error', description: e?.message });
    }
  };

  const onBirthChange = (event, date) => {
    setBirthOpen(false);
    if (event?.type === 'dismissed' || !date) return;
    setBirth(date);
  };

  const initial = (name.trim() || user?.email || '?').charAt(0).toUpperCase();

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }}>
        <PageHeader title="Your details" />
        <ScrollView contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge }} keyboardShouldPersistTaps="handled">
          <View style={styles.head}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initial}</Text>
            </View>
            {user?.email ? <Text style={styles.email}>{user.email}</Text> : null}
          </View>

          <Input
            label="Name"
            value={name}
            onChangeText={setName}
            placeholder="Your name"
            variant="surface"
            leftIcon="person-outline"
            autoCapitalize="words"
            hint="Shown on your Home screen"
          />

          <Input
            label="Mobile number (optional)"
            value={mobile}
            onChangeText={setMobile}
            placeholder="01XXXXXXXXX"
            variant="surface"
            leftIcon="call-outline"
            keyboardType="phone-pad"
          />

          <Text style={[TEXT_STYLES.label, { marginBottom: SPACING.sm }]}>Birth date (optional)</Text>
          <View style={styles.row}>
            <Pressable accessibilityRole="button" onPress={() => setBirthOpen(true)} style={styles.rowMain}>
              <Ionicons name="calendar-outline" size={20} color={COLORS.textMuted} />
              <Text style={[styles.rowText, !birth && { color: COLORS.textMuted }]}>
                {birth ? fmt(birth, 'MMM d, yyyy') : 'Pick a date'}
              </Text>
            </Pressable>
            {birth ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear birth date" onPress={() => setBirth(null)} style={styles.clear}>
                <Ionicons name="close-circle" size={20} color={COLORS.textMuted} />
              </Pressable>
            ) : null}
          </View>

          <Button title="Save" onPress={save} disabled={!changed} style={{ marginTop: SPACING.xl }} />
        </ScrollView>

        {birthOpen ? (
          <DateTimePicker value={birth || new Date(2000, 0, 1)} mode="date" onChange={onBirthChange} />
        ) : null}
      </SafeAreaView>
    </GradientBackground>
  );
}

const styles = themedStyles(() => ({
  head: { alignItems: 'center', marginBottom: SPACING.xl },
  avatar: { width: 80, height: 80, borderRadius: 28, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontFamily: FONT.bold, fontSize: 32 },
  email: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13, marginTop: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surface, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, minHeight: 52 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', paddingHorizontal: SPACING.md },
  rowText: { color: COLORS.textPrimary, fontFamily: FONT.regular, fontSize: 16, marginLeft: SPACING.md },
  clear: { width: 52, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
}));
