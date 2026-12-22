import { useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { useRouter, useSegments } from 'expo-router';
import { useAppLocked } from '../../AppLockGate';
import { useAuth } from '../../../context/AuthContext';
import { parseWidgetLink } from '../../../lib/widget/links';
import { logError } from '../../../lib/log';

// A widget button that starts the app from cold: the signed-in screens do not
// exist yet when the link arrives, so it is dropped (or the form opens with
// nothing behind it and cannot close). Open it again once Home is there. While
// the app is running expo-router handles the link and this does nothing.
export default function useWidgetLaunch() {
  const router = useRouter();
  const segments = useSegments();
  const locked = useAppLocked();
  const { isAuthenticated, bootstrapping } = useAuth();
  const [pending, setPending] = useState(null);
  const top = segments[0];
  // A new app window starts with sign-in still loading. A remount inside a
  // running one (theme change) does not, and must not replay the link.
  const coldStart = useRef(bootstrapping);

  useEffect(() => {
    if (!coldStart.current) return;
    Linking.getInitialURL()
      .then((url) => setPending(parseWidgetLink(url)))
      .catch((e) => logError('widget.launchLink', e));
  }, []);

  useEffect(() => {
    if (!pending || bootstrapping || locked) return;
    if (!isAuthenticated) { setPending(null); return; }
    if (!top) return; // still on the start-up redirect
    try {
      if (top === '(tabs)') {
        setPending(null);
        router.push({ pathname: '/add-transaction', params: { type: pending } });
      } else if (top === 'add-transaction' && !router.canGoBack()) {
        router.replace('/(tabs)'); // then the branch above opens the form over Home
      } else {
        setPending(null);
      }
    } catch (e) {
      setPending(null);
      logError('widget.launchRoute', e);
    }
  }, [pending, bootstrapping, locked, isAuthenticated, top, router]);
}
