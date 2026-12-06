import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, FONT, SPACING, TEXT_STYLES, themedStyles } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import Button from './ui/Button';
import Logo from './Logo';
import {
  getPromptState,
  authenticate,
  getAppLockPrefs,
  shouldLockOnResume,
  shouldLockOnStart,
  subscribeAppLockPrefs,
} from '../lib/appLock';
import { logError } from '../lib/log';

const LockedCtx = createContext(false);
// True while the lock screen is covering the app (screens below stay mounted
// so the user returns to exactly where they were).
export const useAppLocked = () => useContext(LockedCtx);

// Wraps the signed-in part of the app. Welcome / login are never locked:
// the lock only applies when someone is already signed in on a cold start
// or when they come back from the background after the chosen timeout.
const AppLockGate = ({ children }) => {
  const { isAuthenticated, bootstrapping } = useAuth();
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [locked, setLocked] = useState(false);
  const [failed, setFailed] = useState(false);

  const prefsRef = useRef({ enabled: false, timeoutMs: 30000 });
  const authRef = useRef(isAuthenticated);
  authRef.current = isAuthenticated;
  const startDecided = useRef(false);
  const backgroundedAt = useRef(null);

  useEffect(() => {
    let alive = true;
    getAppLockPrefs()
      .then((p) => {
        if (!alive) return;
        prefsRef.current = p;
        setPrefsLoaded(true);
      })
      .catch((e) => {
        logError('appLock.prefs', e);
        if (alive) setPrefsLoaded(true);
      });
    const unsub = subscribeAppLockPrefs((p) => {
      prefsRef.current = p;
      if (!p.enabled) setLocked(false);
    });
    return () => { alive = false; unsub(); };
  }, []);

  // Cold start: decide once, as soon as we know who (if anyone) is signed in.
  useEffect(() => {
    if (!prefsLoaded || bootstrapping || startDecided.current) return;
    startDecided.current = true;
    if (shouldLockOnStart({ enabled: prefsRef.current.enabled, isAuthenticated })) setLocked(true);
  }, [prefsLoaded, bootstrapping, isAuthenticated]);

  const unlock = useCallback(async () => {
    if (getPromptState().promptActive) return;
    setFailed(false);
    try {
      const ok = await authenticate('Unlock MoneyMate');
      if (ok) {
        backgroundedAt.current = null;
        setLocked(false);
      } else {
        setFailed(true);
      }
    } catch (e) {
      logError('appLock.authenticate', e);
      setFailed(true);
    }
  }, []);

  // Ask right away whenever the lock screen appears.
  useEffect(() => {
    if (!locked) return undefined;
    const t = setTimeout(() => { unlock(); }, 350);
    return () => clearTimeout(t);
  }, [locked, unlock]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      const { promptActive, ignoreUntil } = getPromptState();
      const now = Date.now();
      // The system prompt (ours or Settings') makes AppState flicker.
      if (promptActive || now < ignoreUntil) { backgroundedAt.current = null; return; }
      if (next === 'background') {
        if (backgroundedAt.current == null) backgroundedAt.current = now;
        return;
      }
      if (next !== 'active') return;
      const lock = shouldLockOnResume({
        enabled: prefsRef.current.enabled,
        isAuthenticated: authRef.current,
        timeoutMs: prefsRef.current.timeoutMs,
        backgroundedAt: backgroundedAt.current,
        now,
        promptActive,
        ignoreUntil,
      });
      backgroundedAt.current = null;
      if (lock) setLocked(true);
    });
    return () => sub.remove();
  }, []);

  // The Android back button must not reveal the screens under the lock.
  useEffect(() => {
    if (!locked) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, [locked]);

  const cover = !prefsLoaded || locked;

  return (
    <LockedCtx.Provider value={locked}>
      <View style={{ flex: 1 }}>
        {children}
        {cover ? (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: COLORS.bg }]} accessibilityViewIsModal>
            {locked ? (
              <SafeAreaView style={styles.center}>
                <Logo size={84} />
                <Text style={[TEXT_STYLES.h1, { marginTop: SPACING.xl }]}>MoneyMate is locked</Text>
                <Text style={styles.sub}>
                  {failed ? 'That did not work. Try again.' : 'Unlock with your fingerprint, face, or phone PIN.'}
                </Text>
                <Button title="Unlock" onPress={unlock} fullWidth={false} style={{ marginTop: SPACING.xl, minWidth: 200 }} />
              </SafeAreaView>
            ) : null}
          </View>
        ) : null}
      </View>
    </LockedCtx.Provider>
  );
};

const styles = themedStyles(() => ({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: SPACING.xl },
  sub: { marginTop: SPACING.sm, textAlign: 'center', color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14, lineHeight: 20 },
}));

export default AppLockGate;
