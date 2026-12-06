import React from 'react';
import { create, act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { KEYS, getJSON, setJSON } from '../lib/storage';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

jest.mock('../context/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: true, user: { id: 'u1' }, bootstrapping: false, restoring: false }),
}));
let mockUuidCounter = 0;
jest.mock('../utils/uuid', () => ({ uuid: () => `uuid-${++mockUuidCounter}` }));
jest.mock('../lib/notifications', () => ({ maybeAlertBudget: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../lib/syncManager', () => {
  const listeners = new Set();
  return {
    __emit: (event, payload) => listeners.forEach((cb) => cb(event, payload)),
    subscribeSync: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    queueAction: jest.fn().mockResolvedValue(undefined),
    queueActions: jest.fn().mockResolvedValue(undefined),
    getQueueSize: jest.fn().mockResolvedValue(0),
    getLastSync: jest.fn().mockResolvedValue(null),
    getIsOnline: jest.fn().mockResolvedValue(true),
    fullSync: jest.fn().mockResolvedValue({}),
  };
});

const syncManager = require('../lib/syncManager');
const { DataProvider, useData } = require('../context/DataContext');

let api;
const Probe = () => {
  api = useData();
  return null;
};

const mount = async () => {
  let renderer;
  await act(async () => {
    renderer = create(
      <DataProvider>
        <Probe />
      </DataProvider>
    );
  });
  return renderer;
};

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  // Already uploaded, so hydration doesn't queue a blanket push.
  await setJSON(KEYS.CLOUD_PUSHED, { u1: true });
});

describe('DataContext', () => {
  test('first boot seeds a default profile and default categories', async () => {
    await mount();
    expect(api.hydrated).toBe(true);
    expect(api.profiles).toHaveLength(1);
    expect(api.activeProfile.is_default).toBe(true);
    expect(api.categories.length).toBeGreaterThan(0);
  });

  test('creating a profile then switching to it works straight away (no stale closure)', async () => {
    await mount();
    let created;
    await act(async () => {
      created = await api.addProfile({ name: 'Office', mode: 'expense_only' });
      await api.switchProfile(created.id);
    });
    expect(api.activeProfileId).toBe(created.id);
    expect(api.activeProfile.mode).toBe('expense_only'); // mode must be saved, not dropped
  });

  test('two edits fired together are both kept', async () => {
    await mount();
    await act(async () => {
      await Promise.all([
        api.addTransaction({ type: 'expense', amount: 10, title: 'a' }),
        api.addTransaction({ type: 'expense', amount: 20, title: 'b' }),
        api.addTransaction({ type: 'income', amount: 30, title: 'c' }),
      ]);
    });
    expect(api.transactions).toHaveLength(3);
    expect(await getJSON(KEYS.TRANSACTIONS)).toHaveLength(3);
  });

  test('rows a background pull wrote to storage show up without a manual refresh', async () => {
    await mount();
    const profileId = api.activeProfileId;
    await setJSON(KEYS.TRANSACTIONS, [
      { id: 'from-cloud', type: 'expense', amount: 5, profile_id: profileId, created_at: new Date().toISOString() },
    ]);

    await act(async () => {
      syncManager.__emit('pull_done', { changed: true });
    });
    await flush();

    expect(api.transactions.map((t) => t.id)).toEqual(['from-cloud']);
  });

  test('a pull that changed nothing does not reload state', async () => {
    await mount();
    const before = api.transactions;
    await act(async () => {
      syncManager.__emit('pull_done', { changed: false });
    });
    await flush();
    expect(api.transactions).toBe(before);
  });

  test('an edit made after a pull builds on the pulled rows instead of erasing them', async () => {
    await mount();
    // The pull lands in storage; state hasn't reloaded yet.
    await setJSON(KEYS.TRANSACTIONS, [{ id: 'from-cloud', type: 'expense', amount: 5, created_at: new Date().toISOString() }]);

    await act(async () => {
      await api.addTransaction({ type: 'expense', amount: 1, title: 'mine' });
    });

    const stored = await getJSON(KEYS.TRANSACTIONS);
    expect(stored.map((t) => t.id)).toEqual(expect.arrayContaining(['from-cloud']));
    expect(stored).toHaveLength(2);
  });

  test('changes are queued for the cloud', async () => {
    await mount();
    let tx;
    await act(async () => {
      tx = await api.addTransaction({ type: 'expense', amount: 9, title: 'x' });
      await api.deleteTransaction(tx.id);
    });
    expect(syncManager.queueAction).toHaveBeenCalledWith('insert', 'transactions', expect.objectContaining({ id: tx.id }));
    expect(syncManager.queueAction).toHaveBeenCalledWith('delete', 'transactions', { id: tx.id });
  });

  test('deleting a profile removes its data and falls back to the default profile', async () => {
    await mount();
    let office;
    await act(async () => {
      office = await api.addProfile({ name: 'Office' });
      await api.switchProfile(office.id);
      await api.addTransaction({ type: 'expense', amount: 7, title: 'office lunch' });
    });
    await act(async () => {
      await api.deleteProfile(office.id);
    });
    expect(api.profiles.find((p) => p.id === office.id)).toBeUndefined();
    expect(api.activeProfile.is_default).toBe(true);
    expect((await getJSON(KEYS.TRANSACTIONS)).filter((t) => t.profile_id === office.id)).toHaveLength(0);
  });
});
