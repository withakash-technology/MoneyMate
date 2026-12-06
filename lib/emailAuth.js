import { supabase } from './supabase';
import { KEYS, getJSON } from './storage';
import { isOnline, OFFLINE_AUTH_MESSAGE } from './network';

export const OTP_LENGTH = 6;
export const RESEND_SECONDS = 60;

export const INVALID_EMAIL_MESSAGE = 'Enter a valid email address.';
export const RATE_LIMIT_MESSAGE = 'Too many attempts. Please wait a minute and try again.';
export const INVALID_CODE_MESSAGE = "That code isn't right. Check it and try again.";
export const EXPIRED_CODE_MESSAGE = 'That code has expired. Request a new one.';
export const SEND_FAILED_MESSAGE = "Couldn't send the code. Please try again.";
export const VERIFY_FAILED_MESSAGE = "Couldn't verify the code. Please try again.";

export const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
export const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(email));
export const sanitizeCode = (text) => String(text || '').replace(/\D/g, '').slice(0, OTP_LENGTH);

// Maps a Supabase auth error to { error, rateLimited?, invalidCode?, expired? }.
export const mapOtpError = (err, fallback) => {
  const status = err?.status;
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();

  if (status === 429 || code.includes('rate_limit') || msg.includes('rate limit') || msg.includes('too many')) {
    return { error: RATE_LIMIT_MESSAGE, rateLimited: true };
  }
  if (code === 'otp_expired' || msg.includes('expired')) {
    return { error: EXPIRED_CODE_MESSAGE, expired: true };
  }
  if (code === 'invalid_otp' || msg.includes('invalid') || msg.includes('incorrect') || msg.includes('token')) {
    return { error: INVALID_CODE_MESSAGE, invalidCode: true };
  }
  return { error: fallback };
};

// Core flows with injectable dependencies so ordering is testable. Mirrors
// signInWithGoogle in AuthContext: offline check, capture priorUserId, flip
// `restoring` BEFORE the session exists, then completeLogin.
export const createEmailAuth = ({
  auth = () => supabase.auth,
  online = isOnline,
  readPriorUserId = async () => (await getJSON(KEYS.AUTH_USER, null))?.id || null,
  setRestoring,
  completeLogin,
}) => ({
  async sendEmailOtp(email) {
    const addr = normalizeEmail(email);
    if (!isValidEmail(addr)) return { ok: false, error: INVALID_EMAIL_MESSAGE };
    if (!(await online())) return { ok: false, error: OFFLINE_AUTH_MESSAGE, offline: true };
    try {
      const { error } = await auth().signInWithOtp({ email: addr, options: { shouldCreateUser: true } });
      if (error) return { ok: false, ...mapOtpError(error, SEND_FAILED_MESSAGE) };
      return { ok: true };
    } catch (e) {
      return { ok: false, ...mapOtpError(e, SEND_FAILED_MESSAGE) };
    }
  },

  async verifyEmailOtp(email, token) {
    const addr = normalizeEmail(email);
    const code = sanitizeCode(token);
    if (code.length !== OTP_LENGTH) return { ok: false, error: INVALID_CODE_MESSAGE, invalidCode: true };
    if (!(await online())) return { ok: false, error: OFFLINE_AUTH_MESSAGE, offline: true };

    // Read BEFORE verifying — the auth listener overwrites AUTH_USER the
    // moment the session is set (see restoreAfterLogin).
    const priorUserId = await readPriorUserId();

    // `restoring` must be true BEFORE the session exists (see signInWithGoogle).
    setRestoring(true);
    try {
      let data;
      try {
        const res = await auth().verifyOtp({ email: addr, token: code, type: 'email' });
        if (res.error) return { ok: false, ...mapOtpError(res.error, VERIFY_FAILED_MESSAGE) };
        data = res.data;
      } catch (e) {
        return { ok: false, ...mapOtpError(e, VERIFY_FAILED_MESSAGE) };
      }
      if (!data?.session) return { ok: false, error: VERIFY_FAILED_MESSAGE };
      return await completeLogin({ session: data.session }, priorUserId);
    } finally {
      setRestoring(false);
    }
  },
});
