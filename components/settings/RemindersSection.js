import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { useRouter } from 'expo-router';
import DateTimePicker from '@react-native-community/datetimepicker';
import { SPACING } from '../../constants/theme';
import Sheet from '../ui/Sheet';
import SheetHeader from '../ui/SheetHeader';
import Button from '../ui/Button';
import { getReminderPrefs, setReminderPrefs, subscribeReminderPrefs, DEFAULT_REMINDER_PREFS } from '../../lib/reminders';
import { requestPermissions } from '../../lib/notifications';
import { logError } from '../../lib/log';

const timeText = (hour, minute) => {
  const d = new Date(2000, 0, 1, hour, minute);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

const RemindersSection = ({ Section, Row, RowToggle }) => {
  const router = useRouter();
  const [prefs, setPrefs] = useState(DEFAULT_REMINDER_PREFS);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    let alive = true;
    getReminderPrefs().then((p) => { if (alive) setPrefs(p); }).catch((e) => logError('reminders.prefs', e));
    const unsub = subscribeReminderPrefs((p) => setPrefs(p));
    return () => { alive = false; unsub(); };
  }, []);

  const update = useCallback(async (patch) => {
    try {
      if (patch.dailyEnabled || patch.billsEnabled) {
        const ok = await requestPermissions();
        if (!ok) {
          Alert.alert('Notifications are off', 'Allow notifications for MoneyMate in your phone settings to get reminders.');
        }
      }
      await setReminderPrefs(patch);
    } catch (e) {
      logError('reminders.update', e);
    }
  }, []);

  const onTimeChange = (event, date) => {
    if (Platform.OS === 'android') setPicking(false);
    if (event?.type === 'dismissed' || !date) return;
    update({ hour: date.getHours(), minute: date.getMinutes() });
  };

  const pickerValue = new Date(2000, 0, 1, prefs.hour, prefs.minute);

  return (
    <Section title="Reminders">
      <RowToggle
        icon="alarm-outline"
        label="Daily reminder"
        value={prefs.dailyEnabled}
        onChange={(v) => update({ dailyEnabled: v })}
      />
      {prefs.dailyEnabled ? (
        <Row icon="time-outline" label="Reminder time" value={timeText(prefs.hour, prefs.minute)} onPress={() => setPicking(true)} />
      ) : null}
      <RowToggle
        icon="notifications-outline"
        label="Bill reminders"
        value={prefs.billsEnabled}
        onChange={(v) => update({ billsEnabled: v })}
      />
      <Row icon="receipt-outline" label="Bills & subscriptions" onPress={() => router.push('/bills')} />

      {picking && Platform.OS === 'android' ? (
        <DateTimePicker value={pickerValue} mode="time" is24Hour={false} onChange={onTimeChange} />
      ) : null}
      {Platform.OS !== 'android' ? (
        <Sheet visible={picking} onClose={() => setPicking(false)}>
          <SheetHeader title="Reminder time" onClose={() => setPicking(false)} />
          <View style={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge }}>
            <DateTimePicker value={pickerValue} mode="time" display="spinner" onChange={onTimeChange} />
            <Button title="Done" onPress={() => setPicking(false)} />
          </View>
        </Sheet>
      ) : null}
    </Section>
  );
};

export default RemindersSection;
