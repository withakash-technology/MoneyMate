import { requestPermissions } from '../../../lib/notifications';

// Uses the app's existing notification permission. Asked before saving, so the
// reminders are scheduled with the right answer. Saving goes on either way.
export const askForReminders = async (show) => {
  const ok = await requestPermissions();
  if (!ok) {
    show('Notifications are off', {
      description: 'Turn on notifications for MoneyMate to get reminders.',
      variant: 'warning',
    });
  }
};
