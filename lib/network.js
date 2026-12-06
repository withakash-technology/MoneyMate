import NetInfo from '@react-native-community/netinfo';

// True when the device has a usable connection. NetInfo reports
// `isInternetReachable === null` while it is still probing, so only an
// explicit `false` counts as offline — otherwise we'd block people on a
// perfectly good connection for the first second after launch.
export const isOnline = async () => {
  try {
    const state = await NetInfo.fetch();
    return !!state.isConnected && state.isInternetReachable !== false;
  } catch {
    return true;
  }
};

// Shown on the auth screens when there's no connection. Logging in and
// signing up are the only things that truly need the internet — once signed
// in, the app keeps working offline — so say that clearly instead of letting
// the request hang for ~30 s and then fail with a vague error.
export const OFFLINE_AUTH_MESSAGE =
  "You're offline. Connect to the internet to sign in or create your account.";
