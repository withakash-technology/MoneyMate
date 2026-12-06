import { createSecureSessionStorage } from '../lib/secureSessionStorage';
import { scrubEvent, scrubValue } from '../lib/scrub';

const memory = () => {
  const m = new Map();
  return {
    m,
    getItem: async (k) => (m.has(k) ? m.get(k) : null),
    setItem: async (k, v) => { m.set(k, v); },
    removeItem: async (k) => { m.delete(k); },
    getItemAsync: async (k) => (m.has(k) ? m.get(k) : null),
    setItemAsync: async (k, v) => { m.set(k, v); },
    deleteItemAsync: async (k) => { m.delete(k); },
  };
};
let n = 0;
const randomBytes = (len) => Uint8Array.from({ length: len }, () => (n += 7) % 256);

describe('secure session storage', () => {
  const make = () => {
    const plain = memory();
    const secure = memory();
    return { plain, secure, store: createSecureSessionStorage({ plain, secure, randomBytes }) };
  };
  const session = JSON.stringify({ access_token: 'a'.repeat(900), refresh_token: 'r'.repeat(40), user: { email: 'x@y.z' } });

  test('round-trips a large session, and the stored copy is not readable JSON', async () => {
    const { store, plain } = make();
    await store.setItem('sb-auth', session);
    const stored = plain.m.get('sb-auth');
    expect(stored).not.toContain('access_token');
    expect(stored.startsWith('{')).toBe(false);
    expect(await store.getItem('sb-auth')).toBe(session);
  });

  test('the Keystore secret is small enough for SecureStore (~2KB limit)', async () => {
    const { store, secure } = make();
    await store.setItem('sb-auth', session);
    expect(secure.m.get('sb-auth').length).toBeLessThan(2048);
  });

  test('adopts a plaintext session left by an older version, then encrypts it', async () => {
    const { store, plain } = make();
    plain.m.set('sb-auth', session);
    expect(await store.getItem('sb-auth')).toBe(session);
    expect(plain.m.get('sb-auth').startsWith('{')).toBe(false);
    expect(await store.getItem('sb-auth')).toBe(session);
  });

  test('missing Keystore key means signed out, not a crash', async () => {
    const { store, secure } = make();
    await store.setItem('sb-auth', session);
    secure.m.clear();
    expect(await store.getItem('sb-auth')).toBeNull();
  });

  test('removeItem clears both places', async () => {
    const { store, plain, secure } = make();
    await store.setItem('sb-auth', session);
    await store.removeItem('sb-auth');
    expect(plain.m.size + secure.m.size).toBe(0);
  });
});

describe('Sentry scrubbing', () => {
  test('amounts, titles, notes and emails never survive', () => {
    const e = scrubEvent({
      message: 'boom',
      user: { email: 'a@b.c' },
      extra: { amount: 1234.5, title: 'Rent', note: 'secret', nested: { balance: 9, ok: 'fine' } },
      breadcrumbs: [{ category: 'console', message: 'amount 99' }, { category: 'ui', data: { amount: 5, screen: 'home' } }],
    });
    const json = JSON.stringify(e);
    expect(json).not.toMatch(/1234|Rent|secret|a@b\.c|99/);
    expect(e.extra.nested.ok).toBe('fine');
    expect(e.breadcrumbs).toHaveLength(1);
    expect(e.breadcrumbs[0].data.screen).toBe('home');
  });
  test('scrubValue leaves non-sensitive keys alone', () => {
    expect(scrubValue({ screen: 'home', count: 3 })).toEqual({ screen: 'home', count: 3 });
  });
});
