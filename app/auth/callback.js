import { Redirect } from 'expo-router';

// Google sign-in returns to moneymate://auth/callback?code=... . The code is
// consumed by lib/googleAuth.js; this route exists only so the router has
// somewhere to land (otherwise it flashes "Unmatched route"), then hands
// straight back to the auth gate.
export default function AuthCallback() {
  return <Redirect href="/" />;
}
