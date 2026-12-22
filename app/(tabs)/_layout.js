import React from 'react';
import { View, Pressable, Text } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, FONT, GRADIENTS, SHADOWS, themedStyles } from '../../constants/theme';
import { hMedium, hSelection } from '../../utils/haptics';

// Four labelled tabs with the "add" button in the middle. Labels stay visible
// (icon-only bars are ambiguous and unreadable by screen readers).
const TAB_DEFS = [
  { name: 'index', label: 'Home', icon: 'home', iconOutline: 'home-outline' },
  { name: 'history', label: 'History', icon: 'receipt', iconOutline: 'receipt-outline' },
  { name: 'add', label: 'Add', special: true },
  { name: 'analytics', label: 'Stats', icon: 'pie-chart', iconOutline: 'pie-chart-outline' },
  { name: 'tools', label: 'Tools', icon: 'grid', iconOutline: 'grid-outline' },
];

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        // Fade between tabs instead of an instant swap (custom tabBar, so the
        // default transition is not drawn for us).
        animation: 'fade',
        sceneStyle: { backgroundColor: COLORS.bg },
      }}
      tabBar={(props) => <BottomBar {...props} />}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="history" />
      <Tabs.Screen name="analytics" />
      <Tabs.Screen name="tools" />
      {/* Settings is opened from Home (avatar or gear), not from the bar. */}
      <Tabs.Screen name="settings" options={{ href: null }} />
    </Tabs>
  );
}

function BottomBar({ state, navigation }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      {TAB_DEFS.map((def) => {
        if (def.special) {
          return <FabButton key="add" onPress={() => { hMedium(); router.push('/add-transaction'); }} />;
        }
        const tabIndex = state.routes.findIndex((r) => r.name === def.name);
        const focused = state.index === tabIndex;
        return (
          <TabButton
            key={def.name}
            focused={focused}
            icon={focused ? def.icon : def.iconOutline}
            label={def.label}
            onPress={() => {
              hSelection();
              if (tabIndex >= 0) navigation.navigate(state.routes[tabIndex].name);
            }}
          />
        );
      })}
    </View>
  );
}

function TabButton({ focused, icon, label, onPress }) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      onPress={onPress}
      android_ripple={{ color: COLORS.shimmer, borderless: true }}
      style={styles.tab}
    >
      <View style={[styles.indicator, focused && { backgroundColor: COLORS.primary }]} />
      <Ionicons name={icon} size={23} color={focused ? COLORS.primary : COLORS.textMuted} />
      <Text style={[styles.label, { color: focused ? COLORS.primary : COLORS.textMuted, fontFamily: focused ? FONT.semibold : FONT.medium }]}>
        {label}
      </Text>
    </Pressable>
  );
}

function FabButton({ onPress }) {
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <View style={styles.fabSlot}>
      <Animated.View style={anim}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add transaction"
          onPressIn={() => { scale.value = withTiming(0.92, { duration: 90, easing: Easing.out(Easing.cubic) }); }}
          onPressOut={() => { scale.value = withTiming(1, { duration: 130, easing: Easing.out(Easing.cubic) }); }}
          onPress={onPress}
          style={[styles.fabShadow, SHADOWS.glow]}
        >
          <LinearGradient colors={GRADIENTS.fab} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.fab}>
            <Ionicons name="add" size={32} color="#FFFFFF" />
          </LinearGradient>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = themedStyles(() => ({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 6,
    paddingHorizontal: 8,
  },
  tab: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', paddingTop: 4 },
  indicator: { position: 'absolute', top: -7, left: '50%', marginLeft: -11, width: 22, height: 3, borderRadius: 2, backgroundColor: 'transparent' },
  label: { fontSize: 11, marginTop: 3, letterSpacing: 0.1 },
  fabSlot: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 56 },
  fabShadow: { borderRadius: 22, marginTop: -26 },
  fab: { width: 60, height: 60, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
}));
