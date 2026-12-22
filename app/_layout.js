import React, { useEffect } from 'react';
import { View, StatusBar, ActivityIndicator } from 'react-native';
import { Stack, SplashScreen } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';

import { COLORS } from '../constants/theme';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { ThemeProvider, useTheme } from '../context/ThemeContext';
import { DataProvider } from '../context/data/DataProvider';
import { ToastProvider } from '../components/ui/Toast';
import { ensureFirstLaunchPermission } from '../lib/notifications';
import AppLockGate from '../components/AppLockGate';
import RemindersBootstrap from '../components/RemindersBootstrap';
import WidgetSync from '../components/tools/widget/WidgetSync';
import ErrorBoundary from '../components/ErrorBoundary';
import DialogHost from '../components/ui/DialogHost';
import UpdateChecker from '../components/UpdateChecker';
import { initSentry, wrapRoot } from '../lib/sentry';

initSentry();

SplashScreen.preventAutoHideAsync().catch(() => {});

// Lives inside AuthProvider so it can read the login state. Login is
// mandatory: every screen except the auth flow sits behind Stack.Protected,
// which also blocks deep links (moneymate://...) from skipping the gate —
// an unauthenticated visit falls back to `index`, which routes to Welcome.
function RootStack() {
  const { isAuthenticated } = useAuth();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: COLORS.bg },
        animation: 'fade',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="(auth)" />
      <Stack.Protected guard={isAuthenticated}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="add-transaction"
          options={{
            presentation: 'modal',
            animation: 'slide_from_bottom',
            animationDuration: 280,
            gestureEnabled: true,
          }}
        />
        <Stack.Screen name="transaction/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="sync-issues" options={{ animation: 'slide_from_right' }} />
        {/* Feature screens (files are added by the feature branches) */}
        <Stack.Screen name="bills" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="tools" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings/budget" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings/categories" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings/profiles" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings/reminders" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings/currency" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings/appearance" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings/profile" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="settings/delete-data" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="wallets" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="debts" options={{ animation: 'slide_from_right' }} />
      </Stack.Protected>
    </Stack>
  );
}

// Everything below the data providers is keyed on the theme version, so
// switching light/dark remounts the UI and every screen re-reads the new
// palette. Auth + data state live in the providers above and are untouched.
function ThemedApp() {
  const { scheme, version, ready: themeReady } = useTheme();

  if (!themeReady) {
    return <View style={{ flex: 1, backgroundColor: COLORS.bg }} />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <SafeAreaProvider>
        <StatusBar
          barStyle={scheme === 'light' ? 'dark-content' : 'light-content'}
          backgroundColor={COLORS.bg}
          translucent={false}
        />
        <AuthProvider>
          <DataProvider>
            <ToastProvider key={version}>
              <AppLockGate>
                <RemindersBootstrap />
                <WidgetSync />
                <UpdateChecker />
                <RootStack />
              </AppLockGate>
            <DialogHost />
            </ToastProvider>
          </DataProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootLayout() {
  // Load only the 4 weights we use (instead of all 18 from @expo-google-fonts/inter).
  // Each require() pulls a single .ttf into the bundle, saving ~4-5 MB in the APK.
  const [fontsLoaded] = useFonts({
    Inter_400Regular: require('@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf'),
    Inter_500Medium: require('@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf'),
    Inter_600SemiBold: require('@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf'),
    Inter_700Bold: require('@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf'),
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded]);

  // Ask for notification permission once on first launch. Slight delay so
  // the welcome / dashboard screen renders first — the system dialog then
  // appears on top, which feels less abrupt than firing during the splash.
  useEffect(() => {
    if (!fontsLoaded) return;
    const t = setTimeout(() => {
      ensureFirstLaunchPermission().catch(() => {});
    }, 800);
    return () => clearTimeout(t);
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: COLORS.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={COLORS.primary} />
      </View>
    );
  }

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ThemedApp />
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default wrapRoot(RootLayout);
