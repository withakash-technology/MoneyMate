import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { KEYS, getJSON, setJSON } from '../lib/storage';
import { COLORS, applyTheme } from '../constants/theme';

const ThemeContext = createContext(null);

// 'system' follows the phone's light/dark setting.
const resolveScheme = (mode) => {
  if (mode === 'light' || mode === 'dark') return mode;
  return Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
};

export const ThemeProvider = ({ children }) => {
  const [mode, setModeState] = useState('system');
  const [scheme, setScheme] = useState('dark');
  // `version` changes on every applied theme; the UI tree is keyed on it so
  // every screen re-renders with the new palette (see ThemedTree in _layout).
  const [version, setVersion] = useState(0);
  const [ready, setReady] = useState(false);

  const apply = useCallback((nextMode) => {
    const resolved = applyTheme(resolveScheme(nextMode));
    setScheme(resolved);
    setVersion((v) => v + 1);
    SystemUI.setBackgroundColorAsync(COLORS.bg).catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const saved = await getJSON(KEYS.THEME_MODE, 'system');
      if (!alive) return;
      const m = saved === 'light' || saved === 'dark' ? saved : 'system';
      setModeState(m);
      apply(m);
      setReady(true);
    })();
    return () => { alive = false; };
  }, [apply]);

  // Follow the phone's setting while in 'system' mode.
  useEffect(() => {
    if (mode !== 'system') return undefined;
    const sub = Appearance.addChangeListener(() => apply('system'));
    return () => sub.remove();
  }, [mode, apply]);

  const setMode = useCallback(async (next) => {
    setModeState(next);
    apply(next);
    await setJSON(KEYS.THEME_MODE, next);
  }, [apply]);

  const value = useMemo(() => ({ mode, scheme, version, ready, setMode }), [mode, scheme, version, ready, setMode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
};
