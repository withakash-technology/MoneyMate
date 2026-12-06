import { getSentry } from './sentry';
import { scrubValue } from './scrub';

// Replaces the old silent `catch {}` blocks: the error is always visible in
// the dev console and, when Sentry is configured, reported with personal and
// financial fields scrubbed.
export const logError = (where, error, extra) => {
  const err = error instanceof Error ? error : new Error(String(error?.message || error || 'unknown error'));
  // eslint-disable-next-line no-console
  console.warn(`[${where}]`, err.message);
  try {
    getSentry()?.captureException(err, { tags: { where }, extra: scrubValue(extra) });
  } catch {
    // reporting must never throw
  }
};

export const logWarn = (where, message) => {
  // eslint-disable-next-line no-console
  console.warn(`[${where}]`, message);
};
