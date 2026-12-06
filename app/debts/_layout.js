import { Stack } from 'expo-router';

// Makes `debts` a real route group so the pre-registered
// <Stack.Screen name="debts" /> in app/_layout.js matches.
export default function DebtsLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }} />;
}
