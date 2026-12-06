import { Alert } from '../../lib/alert';
import React, { useState } from 'react';
import { Linking, Platform } from 'react-native';
import { useFeature } from '../../context/data/DataProvider';
import { useToast } from '../ui/Toast';
import { hasPermission, requestPermission } from '../../modules/sms-inbox';
import { logError } from '../../lib/log';

// Settings: opt in to suggestions from SMS. Android only.
const SmsSection = ({ Section, Row, RowToggle }) => {
  const { data, api } = useFeature('sms');
  const { show } = useToast();
  const [busy, setBusy] = useState(false);
  if (Platform.OS !== 'android' || !api?.setEnabled) return null;

  const enabled = !!data?.enabled;

  const scanNow = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (!(await hasPermission())) {
        show('Allow SMS access first', { variant: 'error' });
        return;
      }
      const res = await api.scan();
      if (res?.status === 'ok') show(res.added ? `${res.added} new found` : 'Nothing new', { variant: 'success' });
      else if (res?.status === 'error') show('Could not read messages', { variant: 'error' });
    } catch (e) {
      logError('SmsSection.scan', e);
      show('Could not read messages', { variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const onToggle = async (next) => {
    if (!next) { await api.setEnabled(false); return; }
    const ok = (await hasPermission()) || (await requestPermission());
    if (!ok) {
      // Android 13+ blocks SMS access for apps installed outside Play Store
      // ("App was denied access"). The user must allow restricted settings first.
      Alert.alert(
        'SMS access needed',
        'Android blocks SMS access for apps installed outside Play Store until you allow it. Open App info, tap the ⋮ menu, choose "Allow restricted settings", then turn on SMS here.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open app info', onPress: () => Linking.openSettings() },
        ],
      );
      return;
    }
    await api.setEnabled(true);
    scanNow();
  };

  return (
    <Section title="SMS suggestions">
      <RowToggle icon="chatbubble-ellipses-outline" label="Suggest transactions from SMS" value={enabled} onChange={onToggle} />
      <Row
        icon="shield-checkmark-outline"
        label="Messages stay on this phone. Only transactions you approve are saved and synced."
      />
      {enabled ? <Row icon="refresh-outline" label={busy ? 'Scanning...' : 'Scan now'} onPress={scanNow} /> : null}
    </Section>
  );
};

export default SmsSection;
