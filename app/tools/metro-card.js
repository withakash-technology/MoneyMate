import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Text, View } from 'react-native';
import { Group, ToolScreen } from '../../components/tools/ToolKit';
import Button from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import LastReading from '../../components/tools/metro-card/LastReading';
import { cancelScan, getNfcState, openNfcSettings, scanCard } from '../../components/tools/metro-card/nfcReader';
import { useTool } from '../../lib/tools/useTool';
import { toScanData } from '../../lib/tools/metro-card';
import { COLORS, FONT, SPACING, themedStyles } from '../../constants/theme';
import { hError, hSuccess } from '../../utils/haptics';
import { logError } from '../../lib/log';

const BLOCKED = {
  unavailable: 'Card reading needs the installed MoneyMate app on an Android phone. It does not work in Expo Go.',
  unsupported: 'This phone does not have NFC, so it cannot read cards.',
  off: 'NFC is turned off. Turn it on to read your card.',
  error: 'NFC could not start. Try again.',
};

export default function MetroCardScreen() {
  const { items, add, update } = useTool('metro_scan');
  const saved = items[0];
  const [nfc, setNfc] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');
  // A reading that could not be saved is still shown.
  const [unsaved, setUnsaved] = useState(null);
  const alive = useRef(true);

  const checkNfc = useCallback(async () => {
    const state = await getNfcState();
    if (alive.current) setNfc(state);
    return state;
  }, []);

  useEffect(() => {
    alive.current = true;
    checkNfc();
    // Coming back from the NFC settings page.
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') checkNfc(); });
    return () => {
      alive.current = false;
      sub.remove();
      cancelScan();
    };
  }, [checkNfc]);

  const save = async (data) => {
    try {
      if (saved) await update(saved.id, { data });
      else await add({ title: 'Last metro card reading', data });
      if (alive.current) setUnsaved(null);
    } catch (e) {
      logError('metroCard.save', e);
      if (alive.current) {
        setUnsaved(data);
        setError('Read the card, but could not save it.');
      }
    }
  };

  const scan = async () => {
    setError('');
    if ((await checkNfc()) !== 'ready') return;
    setScanning(true);
    try {
      const summary = await scanCard();
      hSuccess();
      await save(toScanData(summary));
    } catch (e) {
      if (e?.code !== 'cancelled' && alive.current) {
        hError();
        setError(e?.message || 'Could not read the card. Try again.');
      }
    } finally {
      if (alive.current) setScanning(false);
    }
  };

  const data = unsaved || saved?.data;
  const blocked = BLOCKED[nfc];
  // No button on a phone that can never read the card.
  let action = null;
  if (nfc === 'off') action = <Button title="Open NFC settings" onPress={openNfcSettings} />;
  else if (nfc === 'error') action = <Button title="Try again" onPress={checkNfc} />;
  else if (nfc === null || nfc === 'ready') {
    action = <Button title={data ? 'Scan again' : 'Scan card'} onPress={scan} disabled={!nfc} />;
  }

  return (
    <ToolScreen title="Metro card">
      {scanning ? (
        <Group padded>
          <View style={styles.waiting} accessibilityLiveRegion="polite">
            <ActivityIndicator color={COLORS.primary} size="large" />
            <Text style={styles.message}>Hold your card flat against the back of your phone and keep it still.</Text>
          </View>
          <Button title="Cancel" variant="outline" onPress={cancelScan} />
        </Group>
      ) : null}

      {!scanning && !data ? (
        <EmptyState
          icon="radio-outline"
          title="Check your metro card"
          subtitle={blocked || 'Scan an MRT Pass or Rapid Pass to see its balance and recent trips.'}
          action={action}
        />
      ) : null}

      {!scanning && data ? (
        <View style={{ marginBottom: SPACING.lg }}>
          {blocked ? <Text style={styles.message}>{blocked}</Text> : null}
          {action}
        </View>
      ) : null}

      {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
      {data ? <LastReading data={data} /> : null}

      <Text style={styles.credit}>
        Read only: nothing is written to your card. Card format learned from the open-source MRT Buddy project.
      </Text>
    </ToolScreen>
  );
}

const styles = themedStyles(() => ({
  waiting: { alignItems: 'center', paddingVertical: SPACING.lg },
  message: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14, lineHeight: 20, textAlign: 'center', marginVertical: SPACING.md },
  error: { color: COLORS.danger, fontFamily: FONT.medium, fontSize: 14, textAlign: 'center', marginBottom: SPACING.lg },
  credit: { color: COLORS.textMuted, fontFamily: FONT.regular, fontSize: 12, textAlign: 'center', marginTop: SPACING.md },
}));
