import { getNotifications, requestPermissions } from '../../../lib/notifications';

// Asked only when the user turns a reminder on or saves something that has one.
// Returns false when notifications are switched off for the app.
export const ensureNotifications = async () => {
  if (!getNotifications()) return true; // web / Expo Go: nothing to ask for
  return requestPermissions();
};

export const NOTIFICATIONS_OFF = 'Notifications are off. Turn them on in phone settings to get reminders.';
