// Shared jest setup. Keeps native-module mocks in one place so individual
// test files can stay focused on app logic.

// AsyncStorage: official in-memory mock (reset per test via `AsyncStorage.clear()`).
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

// NetInfo: official mock reports "connected + reachable" by default.
jest.mock('@react-native-community/netinfo', () =>
  require('@react-native-community/netinfo/jest/netinfo-mock.js')
);

// lib/supabase.js throws at import time when the EXPO_PUBLIC_* env vars are
// missing and otherwise builds a real client. Tests never talk to the network,
// so replace the module with a stub each test can configure.
jest.mock('./lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn().mockResolvedValue({ data: { session: null } }),
      refreshSession: jest.fn().mockResolvedValue({ error: null }),
    },
    from: jest.fn(),
    rpc: jest.fn(),
  },
}));
