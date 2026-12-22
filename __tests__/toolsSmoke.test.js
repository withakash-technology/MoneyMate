/**
 * Every tool screen (and the Tools tab) must render with no records, inside the
 * real UI components. Catches a broken import or a crash on the empty state.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import fs from 'fs';
import path from 'path';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
const mockApi = { add: jest.fn(), update: jest.fn(), remove: jest.fn() };
const mockFeatures = {
  tools: { data: { items: [] }, api: mockApi },
  wallets: { data: { wallets: [], balances: {} }, api: {} },
  debts: { data: { people: [], entries: [], balances: {}, pabo: 0, dibo: 0 }, api: {} },
};

// The animation library needs a native runtime; a flat stand-in is enough here.
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));
jest.mock('react-native-gesture-handler', () => {
  const { View } = require('react-native');
  const chain = () => { const g = {}; g.onUpdate = () => g; g.onEnd = () => g; return g; };
  return { Gesture: { Pan: chain }, GestureDetector: ({ children }) => children, GestureHandlerRootView: View };
});
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({}),
  useSegments: () => ['tools'],
  useFocusEffect: () => {},
}));
jest.mock('../context/data/DataProvider', () => ({
  useData: () => ({ settings: { currency: 'BDT' }, transactions: [], categories: [], activeProfile: { id: 'p', mode: 'salary' }, profiles: [], hydrated: true }),
  useFeature: (name) => mockFeatures[name],
}));
jest.mock('../context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { id: 'u1', email: 'a@b.c' } }) }));
jest.mock('../components/ui/Toast', () => ({ useToast: () => ({ show: jest.fn() }) }));

const dir = path.join(__dirname, '..', 'app', 'tools');
const screens = fs.readdirSync(dir).filter((f) => f.endsWith('.js') && !f.startsWith('_'));

const render = async (Screen) => {
  let tree;
  await act(async () => { tree = TestRenderer.create(<Screen />); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return tree;
};

describe('tool screens render', () => {
  test('there is one screen per registry entry', () => {
    const { TOOL_GROUPS } = require('../constants/tools');
    const slugs = TOOL_GROUPS.flatMap((g) => g.tools.map((t) => `${t.slug}.js`)).sort();
    expect(screens.slice().sort()).toEqual(slugs);
  });

  test.each(screens)('%s', async (file) => {
    const tree = await render(require(path.join(dir, file)).default);
    const text = JSON.stringify(tree.toJSON());
    expect(text).not.toContain('Coming soon');
    expect(text.length).toBeGreaterThan(200);
    await act(async () => { tree.unmount(); });
  });

  test('Tools tab', async () => {
    const tree = await render(require('../app/(tabs)/tools').default);
    expect(JSON.stringify(tree.toJSON())).toContain('Bazar list');
    await act(async () => { tree.unmount(); });
  });
});
