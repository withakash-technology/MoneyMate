import React from 'react';
import { Linking, Platform } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import WidgetSync from '../../components/tools/widget/WidgetSync';
import { syncWidget } from '../../lib/widget';
import { setShowAmounts } from '../../lib/widget/prefs';

let mockAuth;
let mockData;
let mockSegments = [];
const mockRouter = { push: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => false) };

jest.mock('../../context/AuthContext', () => ({ useAuth: () => mockAuth }));
jest.mock('../../context/data/DataProvider', () => ({
  useData: () => mockData,
  // No saved namaz settings: the widget shows no prayer line.
  useFeature: () => ({ data: { items: [] } }),
}));
jest.mock('../../components/AppLockGate', () => ({ useAppLocked: () => false }));
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, useSegments: () => mockSegments }));
jest.mock('../../lib/widget', () => ({ syncWidget: jest.fn() }));

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const lastSnapshot = () => syncWidget.mock.calls.at(-1)[0];

describe('WidgetSync', () => {
  const originalOS = Platform.OS;
  beforeAll(() => { Platform.OS = 'android'; });
  afterAll(() => { Platform.OS = originalOS; });

  it('keeps the widget in step and opens a cold-start widget link over Home', async () => {
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue('moneymate://add-transaction?type=income&from=widget');
    mockAuth = { isAuthenticated: false, bootstrapping: true, user: null };
    mockData = { hydrated: false, transactions: [], settings: { currency: 'BDT' }, activeProfile: null };

    let tree;
    await act(async () => { tree = TestRenderer.create(<WidgetSync />); });
    await flush();
    // Who is signed in is not known yet: leave the widget alone.
    expect(syncWidget).not.toHaveBeenCalled();
    expect(mockRouter.push).not.toHaveBeenCalled();

    mockAuth = { isAuthenticated: true, bootstrapping: false, user: { id: 'u1' } };
    mockData = {
      ...mockData, hydrated: true,
      transactions: [{ type: 'expense', amount_minor: 5000, created_at: new Date().toISOString() }],
    };
    await act(async () => { tree.update(<WidgetSync />); });
    expect(lastSnapshot()).toMatchObject({ signedIn: true, spent: null });

    mockSegments = ['(tabs)'];
    await act(async () => { tree.update(<WidgetSync />); });
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/add-transaction', params: { type: 'income' } });

    await act(async () => { await setShowAmounts('u1', true); });
    expect(lastSnapshot().spent).toBe('৳50');
    await act(async () => { await setShowAmounts('u1', false); });
    expect(lastSnapshot().spent).toBeNull();

    await act(async () => { await setShowAmounts('u1', true); });
    mockAuth = { isAuthenticated: false, bootstrapping: false, user: null };
    await act(async () => { tree.update(<WidgetSync />); });
    expect(lastSnapshot()).toMatchObject({ signedIn: false, spent: null });

    // A remount (theme change) must not replay the launch link.
    mockAuth = { isAuthenticated: true, bootstrapping: false, user: { id: 'u1' } };
    await act(async () => { tree.unmount(); });
    await act(async () => { tree = TestRenderer.create(<WidgetSync />); });
    await flush();
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    await act(async () => { tree.unmount(); });

    // A new window in the same process (app was closed, then the button tapped):
    // sign-in loads again, so the link is handled again.
    mockAuth = { isAuthenticated: false, bootstrapping: true, user: null };
    mockSegments = [];
    await act(async () => { tree = TestRenderer.create(<WidgetSync />); });
    await flush();
    mockAuth = { isAuthenticated: true, bootstrapping: false, user: { id: 'u1' } };
    mockSegments = ['add-transaction']; // kept by the router, nothing behind it
    await act(async () => { tree.update(<WidgetSync />); });
    expect(mockRouter.replace).toHaveBeenCalledWith('/(tabs)');
    mockSegments = ['(tabs)'];
    await act(async () => { tree.update(<WidgetSync />); });
    expect(mockRouter.push).toHaveBeenCalledTimes(2);
    await act(async () => { tree.unmount(); });
  });
});
