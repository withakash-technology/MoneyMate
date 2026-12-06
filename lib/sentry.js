import { scrubEvent, scrubBreadcrumb } from './scrub';

// Sentry is optional at runtime: no DSN (dev, Expo Go, tests) means no
// reporting and nothing breaks.
let Sentry = null;
try {
  // eslint-disable-next-line global-require
  Sentry = require('@sentry/react-native');
} catch {
  Sentry = null;
}

export const getSentry = () => Sentry;

export const initSentry = () => {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (!Sentry || !dsn) return false;
  Sentry.init({
    dsn,
    sendDefaultPii: false,
    enableAutoSessionTracking: true,
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  });
  return true;
};

export const wrapRoot = (Component) => (Sentry && process.env.EXPO_PUBLIC_SENTRY_DSN ? Sentry.wrap(Component) : Component);
