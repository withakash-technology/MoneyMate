import AsyncStorage from '@react-native-async-storage/async-storage';
import { buildSnapshot, describeSnapshot } from '../../lib/widget/snapshot';
import { getWidgetPrefs, setShowAmounts, showsAmounts, subscribeWidgetPrefs } from '../../lib/widget/prefs';
import { parseWidgetLink, widgetLink } from '../../lib/widget/links';

const NOW = new Date(2026, 11, 22, 12, 0);
const tx = (type, amount_minor, date = NOW) => ({ type, amount_minor, created_at: date.toISOString() });
const transactions = [
  tx('expense', 12000), tx('expense', 5050), tx('income', 900000), tx('transfer', 70000),
  tx('expense', 99900, new Date(2026, 11, 21, 23, 0)),
];
const base = { now: NOW, signedIn: true, showAmounts: true, transactions, currency: 'BDT' };

describe('widget snapshot', () => {
  it("adds up only today's expenses", () => {
    expect(buildSnapshot(base).spent).toBe('৳170.50');
    expect(buildSnapshot({ ...base, transactions: [] }).spent).toBe('৳0');
  });

  it('holds no amount when the switch is off', () => {
    const snapshot = buildSnapshot({ ...base, showAmounts: false });
    expect(snapshot.spent).toBeNull();
    expect(JSON.stringify(snapshot)).not.toMatch(/170|৳/);
    expect(describeSnapshot(snapshot, NOW).value).toBe('Hidden');
  });

  it('holds nothing when signed out, even with the switch on', () => {
    const snapshot = buildSnapshot({ ...base, signedIn: false, expenseOnly: true, nextPrayer: { name: 'Asr', time: NOW } });
    expect(snapshot).toEqual({ signedIn: false, day: '2026-12-22', spent: null, expenseOnly: false, prayer: null });
    expect(describeSnapshot(snapshot, NOW)).toMatchObject({ value: 'Sign in', note: null });
  });

  it("never shows yesterday's total as today's", () => {
    const tomorrow = new Date(2026, 11, 23, 0, 30);
    expect(describeSnapshot(buildSnapshot(base), tomorrow).value).toBe('Open to update');
    expect(describeSnapshot(null, NOW).value).toBe('Open to update');
  });

  it('shows the next prayer until its time has passed', () => {
    const snapshot = buildSnapshot({ ...base, nextPrayer: { name: 'Asr', time: new Date(2026, 11, 22, 15, 45) } });
    expect(describeSnapshot(snapshot, NOW).note).toBe('Asr 3:45 PM');
    expect(describeSnapshot(snapshot, new Date(2026, 11, 22, 16)).note).toBeNull();
    expect(buildSnapshot({ ...base, nextPrayer: { name: 'Asr', time: 'soon' } }).prayer).toBeNull();
    expect(buildSnapshot({ ...base, nextPrayer: null }).prayer).toBeNull();
  });

  it('drops the income button for expense-only profiles', () => {
    expect(describeSnapshot(buildSnapshot({ ...base, expenseOnly: true }), NOW).showIncome).toBe(false);
  });
});

describe('widget preference', () => {
  beforeEach(() => AsyncStorage.clear());

  it('is off by default and belongs to one account', async () => {
    expect(showsAmounts(await getWidgetPrefs(), 'a')).toBe(false);
    const seen = jest.fn();
    const stop = subscribeWidgetPrefs(seen);
    await setShowAmounts('a', true);
    stop();
    expect(showsAmounts(await getWidgetPrefs(), 'a')).toBe(true);
    expect(showsAmounts(await getWidgetPrefs(), 'b')).toBe(false);
    expect(showsAmounts(await getWidgetPrefs(), undefined)).toBe(false);
    expect(seen).toHaveBeenCalledWith({ showAmountsFor: 'a' });
    await setShowAmounts('a', false);
    expect(showsAmounts(await getWidgetPrefs(), 'a')).toBe(false);
  });

  it('stays hidden if the stored value is damaged', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await AsyncStorage.setItem('@moneymate:widget_prefs', '{broken');
    expect(showsAmounts(await getWidgetPrefs(), 'a')).toBe(false);
    console.warn.mockRestore();
  });
});

describe('widget links', () => {
  it('round-trips the two buttons and ignores other links', () => {
    expect(parseWidgetLink(widgetLink('expense'))).toBe('expense');
    expect(parseWidgetLink(widgetLink('income'))).toBe('income');
    expect(parseWidgetLink('moneymate://add-transaction?type=income')).toBeNull();
    expect(parseWidgetLink('moneymate://tools/notes')).toBeNull();
    expect(parseWidgetLink(null)).toBeNull();
  });
});

describe('widget drawing and native access', () => {
  const load = (android) => {
    jest.resetModules();
    const RN = require('react-native');
    const library = {
      registerWidgetTaskHandler: jest.fn(),
      requestWidgetUpdate: jest.fn(async () => {}),
      requestPinWidget: jest.fn(async () => true),
    };
    if (android) {
      RN.Platform.OS = 'android';
      RN.NativeModules.AndroidWidget = {};
    }
    jest.doMock('react-native-android-widget', () => {
      if (!android) throw new Error('native module missing');
      const actual = (name) => jest.requireActual(`react-native-android-widget/src/widgets/${name}`)[name];
      return { ...library, FlexWidget: actual('FlexWidget'), TextWidget: actual('TextWidget') };
    });
    return { widget: require('../../lib/widget'), library, RN };
  };
  const stored = async () => {
    const storage = require('@react-native-async-storage/async-storage');
    return JSON.parse(await (storage.default || storage).getItem('@moneymate:widget_snapshot'));
  };

  afterEach(() => {
    const RN = require('react-native');
    delete RN.NativeModules.AndroidWidget;
    RN.Platform.OS = 'ios';
    jest.dontMock('react-native-android-widget');
  });

  it('does nothing, without throwing, where the module is missing', async () => {
    const { widget } = load(false);
    expect(widget.isWidgetAvailable()).toBe(false);
    expect(() => widget.registerWidget()).not.toThrow();
    await expect(widget.pinWidget()).resolves.toBe(false);
    await expect(widget.syncWidget(buildSnapshot(base))).resolves.toBeUndefined();
  });

  it('stores the snapshot, then redraws, in order', async () => {
    const { widget, library } = load(true);
    widget.syncWidget(buildSnapshot(base));
    await widget.syncWidget(buildSnapshot({ ...base, signedIn: false }));
    expect((await stored()).signedIn).toBe(false);
    expect(library.requestWidgetUpdate).toHaveBeenCalledTimes(2);
    expect(library.requestWidgetUpdate.mock.calls[1][0].widgetName).toBe('MoneyWidget');
  });

  it('draws the saved snapshot headless, with both buttons and no hidden amount', async () => {
    const { widget, library } = load(true);
    const { buildWidgetTree } = jest.requireActual('react-native-android-widget/src/api/build-widget-tree');
    widget.registerWidget();
    const handler = library.registerWidgetTaskHandler.mock.calls[0][0];
    const renderWidget = jest.fn();

    await widget.syncWidget(buildSnapshot({ ...base, now: new Date(), showAmounts: false }));
    await handler({ widgetAction: 'WIDGET_ADDED', renderWidget });
    const { light, dark } = renderWidget.mock.calls[0][0];
    for (const tree of [buildWidgetTree(light), buildWidgetTree(dark)]) {
      const text = JSON.stringify(tree);
      expect(text).toContain('moneymate://add-transaction?type=expense&from=widget');
      expect(text).toContain('moneymate://add-transaction?type=income&from=widget');
      expect(text).toContain('Hidden');
      expect(text).not.toContain('৳');
    }

    await handler({ widgetAction: 'WIDGET_DELETED', renderWidget });
    expect(renderWidget).toHaveBeenCalledTimes(1);
  });

  it('matches the widget declared in app.json', () => {
    const { widget } = load(false);
    const plugin = require('../../app.json').expo.plugins.find((p) => p[0] === 'react-native-android-widget');
    expect(plugin[1].widgets.map((w) => w.name)).toEqual([widget.WIDGET_NAME]);
    expect(require('../../package.json').main).toBe('index.js');
  });
});
