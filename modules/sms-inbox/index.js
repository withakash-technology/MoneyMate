import { Platform, PermissionsAndroid } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { logError } from '../../lib/log';

// Android-only SMS inbox reader. On iOS, web, Jest, or a build where the
// native module is missing, every call quietly returns "nothing".
const Native = Platform.OS === 'android' ? requireOptionalNativeModule('SmsInbox') : null;

export const isAvailable = () => !!Native;

export const hasPermission = async () => {
  if (!Native) return false;
  try {
    return await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS);
  } catch (e) {
    logError('smsInbox.hasPermission', e);
    return false;
  }
};

export const requestPermission = async () => {
  if (!Native) return false;
  try {
    const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_SMS, {
      title: 'Read SMS',
      message: 'MoneyMate reads bKash, Nagad and bank messages on this phone to suggest transactions. Nothing leaves your phone.',
      buttonPositive: 'Allow',
      buttonNegative: 'Not now',
    });
    return res === PermissionsAndroid.RESULTS.GRANTED;
  } catch (e) {
    logError('smsInbox.requestPermission', e);
    return false;
  }
};

// -> [{ id, address, body, date }] newest first; [] when unavailable.
export const readSince = async (sinceMs, senders, limit = 300) => {
  if (!Native) return [];
  return Native.readSince(Number(sinceMs) || 0, senders || [], Number(limit) || 300);
};

export default { isAvailable, hasPermission, requestPermission, readSince };
