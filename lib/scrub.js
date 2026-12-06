// Removes anything financial or personal from an object before it leaves the
// device (Sentry events, breadcrumbs). Pure, so it can be tested.
const SENSITIVE_KEY = /amount|balance|title|note|email|body|name|phone|mobile|birth|token|password|secret|authorization|message_body|sms/i;

export const scrubValue = (value, depth = 0) => {
  if (value == null || depth > 6) return value;
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEY.test(k) ? '[scrubbed]' : scrubValue(v, depth + 1);
    }
    return out;
  }
  return value;
};

// Sentry beforeSend: keep the stack and the error type, drop user data.
export const scrubEvent = (event) => {
  if (!event) return event;
  const e = { ...event };
  delete e.user;
  delete e.request;
  if (e.extra) e.extra = scrubValue(e.extra);
  if (e.contexts) e.contexts = scrubValue(e.contexts);
  if (e.tags) e.tags = scrubValue(e.tags);
  if (Array.isArray(e.breadcrumbs)) {
    e.breadcrumbs = e.breadcrumbs.filter((b) => b.category !== 'console').map((b) => ({ ...b, data: scrubValue(b.data) }));
  }
  return e;
};

export const scrubBreadcrumb = (b) => (b && b.category === 'console' ? null : b && { ...b, data: scrubValue(b.data) });
