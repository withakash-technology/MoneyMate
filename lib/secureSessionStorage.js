import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import aesjs from 'aes-js';
import 'react-native-get-random-values';

// Supabase stores the whole session (access + refresh token) under one key.
// SecureStore (Android Keystore) is the right place for secrets but limits a
// value to ~2 KB, which a session exceeds. So: a random 256-bit AES key per
// write lives in SecureStore, and only the ciphertext goes in AsyncStorage.
// Without the Keystore key the ciphertext is useless.
export const createSecureSessionStorage = ({ plain, secure, randomBytes }) => ({
  async getItem(key) {
    const raw = await plain.getItem(key);
    if (raw == null) return null;
    // A session written by an older app version is plain JSON. Adopt it:
    // re-save it encrypted so the plaintext copy is gone after first read.
    if (raw.startsWith('{')) {
      await this.setItem(key, raw);
      return raw;
    }
    const keyHex = await secure.getItemAsync(key);
    if (!keyHex) return null; // key lost (e.g. device restore): sign in again
    try {
      const cipher = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(keyHex), new aesjs.Counter(1));
      return aesjs.utils.utf8.fromBytes(cipher.decrypt(aesjs.utils.hex.toBytes(raw)));
    } catch {
      return null;
    }
  },
  async setItem(key, value) {
    const aesKey = randomBytes(32);
    const cipher = new aesjs.ModeOfOperation.ctr(aesKey, new aesjs.Counter(1));
    const encrypted = cipher.encrypt(aesjs.utils.utf8.toBytes(value));
    await secure.setItemAsync(key, aesjs.utils.hex.fromBytes(aesKey));
    await plain.setItem(key, aesjs.utils.hex.fromBytes(encrypted));
  },
  async removeItem(key) {
    await plain.removeItem(key);
    await secure.deleteItemAsync(key);
  },
});

const randomBytes = (n) => {
  const b = new Uint8Array(n);
  // eslint-disable-next-line no-undef
  crypto.getRandomValues(b);
  return b;
};

// Web (dev preview only) has no Keystore: keep the old behaviour there.
export const sessionStorage =
  Platform.OS === 'web'
    ? AsyncStorage
    : createSecureSessionStorage({ plain: AsyncStorage, secure: SecureStore, randomBytes });
