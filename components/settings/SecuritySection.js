import { Alert } from '../../lib/alert';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SPACING } from '../../constants/theme';
import Sheet from '../ui/Sheet';
import SheetHeader from '../ui/SheetHeader';
import Chip from '../ui/Chip';
import {
  TIMEOUT_OPTIONS,
  authenticate,
  getAppLockPrefs,
  getLockSupport,
  setAppLockPrefs,
  subscribeAppLockPrefs,
  timeoutLabel,
  DEFAULT_APP_LOCK,
} from '../../lib/appLock';
import { logError } from '../../lib/log';

const SecuritySection = ({ Section, Row, RowToggle }) => {
  const [prefs, setPrefs] = useState(DEFAULT_APP_LOCK);
  const [timeoutSheet, setTimeoutSheet] = useState(false);

  useEffect(() => {
    let alive = true;
    getAppLockPrefs().then((p) => { if (alive) setPrefs(p); }).catch((e) => logError('appLock.prefs', e));
    const unsub = subscribeAppLockPrefs((p) => setPrefs(p));
    return () => { alive = false; unsub(); };
  }, []);

  // Turning the lock on or off requires proving it is you first.
  const toggle = async (next) => {
    try {
      if (next) {
        const support = await getLockSupport();
        if (support !== 'ready') {
          Alert.alert(
            'Set up a screen lock first',
            'App lock uses your phone\'s fingerprint, face, PIN or pattern. Set one up in your phone settings, then come back.'
          );
          return;
        }
      }
      const ok = await authenticate(next ? 'Turn on app lock' : 'Turn off app lock');
      if (!ok) return;
      await setAppLockPrefs({ enabled: next });
    } catch (e) {
      logError('appLock.toggle', e);
    }
  };

  return (
    <Section title="Security">
      <RowToggle icon="lock-closed-outline" label="App lock" value={prefs.enabled} onChange={toggle} />
      {prefs.enabled ? (
        <Row icon="timer-outline" label="Lock after" value={timeoutLabel(prefs.timeoutMs)} onPress={() => setTimeoutSheet(true)} />
      ) : null}

      <Sheet visible={timeoutSheet} onClose={() => setTimeoutSheet(false)}>
        <SheetHeader title="Lock after" subtitle="How long MoneyMate can stay in the background before it asks again." onClose={() => setTimeoutSheet(false)} />
        <View style={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge, flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
          {TIMEOUT_OPTIONS.map((o) => (
            <Chip
              key={o.value}
              label={o.label}
              selected={prefs.timeoutMs === o.value}
              onPress={async () => {
                try {
                  await setAppLockPrefs({ timeoutMs: o.value });
                } catch (e) {
                  logError('appLock.timeout', e);
                }
                setTimeoutSheet(false);
              }}
            />
          ))}
        </View>
      </Sheet>
    </Section>
  );
};

export default SecuritySection;
