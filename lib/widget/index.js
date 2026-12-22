import React from 'react';
import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { logError } from '../log';

export const WIDGET_NAME = 'MoneyWidget'; // must match app.json
const SNAPSHOT_KEY = '@moneymate:widget_snapshot';

// The widget module is missing in Expo Go and on iOS, and importing the library
// without it throws. So check first and load late (see components/tools/metro-card/nfcReader.js).
let native; // undefined = not tried, null = unavailable
const loadNative = () => {
  if (native !== undefined) return native;
  native = null;
  if (Platform.OS !== 'android') return native;
  if (!(TurboModuleRegistry?.get?.('AndroidWidget') || NativeModules?.AndroidWidget)) return native;
  try {
    native = {
      library: require('react-native-android-widget'),
      MoneyWidget: require('../../components/tools/widget/MoneyWidget').default,
    };
  } catch (e) {
    logError('widget.load', e);
  }
  return native;
};

export const isWidgetAvailable = () => !!loadNative();

const readSnapshot = async () => {
  try {
    const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    logError('widget.read', e);
    return null;
  }
};

// Light and dark versions; the launcher picks by the phone's theme.
const draw = ({ MoneyWidget }, snapshot) => {
  const now = new Date();
  return {
    light: <MoneyWidget snapshot={snapshot} now={now} scheme="light" />,
    dark: <MoneyWidget snapshot={snapshot} now={now} scheme="dark" />,
  };
};

// Runs headless when Android adds, resizes or refreshes a widget.
const widgetTaskHandler = async ({ widgetAction, renderWidget }) => {
  if (widgetAction === 'WIDGET_DELETED') return;
  try {
    const loaded = loadNative();
    if (loaded) renderWidget(draw(loaded, await readSnapshot()));
  } catch (e) {
    logError('widget.task', e);
  }
};

export const registerWidget = () => {
  try {
    loadNative()?.library.registerWidgetTaskHandler(widgetTaskHandler);
  } catch (e) {
    logError('widget.register', e);
  }
};

const push = async (snapshot) => {
  try {
    await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch (e) {
    logError('widget.save', e);
    // An older snapshot with amounts must not come back on the next redraw.
    await AsyncStorage.removeItem(SNAPSHOT_KEY).catch((err) => logError('widget.clear', err));
  }
  // Redraw even if saving failed: this call may be the one hiding the amounts.
  try {
    const loaded = loadNative();
    await loaded?.library.requestWidgetUpdate({ widgetName: WIDGET_NAME, renderWidget: () => draw(loaded, snapshot) });
  } catch (e) {
    logError('widget.update', e);
  }
};

// One at a time, so an older snapshot can never land after a newer one.
let queue = Promise.resolve();
export const syncWidget = (snapshot) => {
  queue = queue.then(() => push(snapshot));
  return queue;
};

// true when the launcher showed its "add widget" prompt.
export const pinWidget = async () => {
  try {
    const loaded = loadNative();
    return loaded ? !!(await loaded.library.requestPinWidget({ widgetName: WIDGET_NAME })) : false;
  } catch (e) {
    logError('widget.pin', e);
    return false;
  }
};
