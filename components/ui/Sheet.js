import { KAV_BEHAVIOR } from '../../constants/keyboard';
import React, { useEffect, useState } from 'react';
import { Modal, View, Pressable, Dimensions, StyleSheet, KeyboardAvoidingView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  runOnJS,
  Easing,
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { COLORS, RADIUS, SHADOWS, SPACING, themedStyles } from '../../constants/theme';
import { useAppLocked } from '../../context/LockContext';

// A bottom sheet floats over a dimmed backdrop, leaves the top of the screen
// visible, and rises from the bottom edge. Tap the backdrop or drag the handle
// down to dismiss.
const WINDOW_HEIGHT = Dimensions.get('window').height;
const SHEET_HEIGHT = Math.round(WINDOW_HEIGHT * 0.9) - 8;
const OPEN_MS = 300;
const CLOSE_MS = 220;

const Sheet = ({ visible, onClose, children }) => {
  const translateY = useSharedValue(SHEET_HEIGHT);
  // Build the sheet's children only after it is first opened. A settings page
  // has ~10 sheets; without this all of them mount on every render.
  const [everOpened, setEverOpened] = useState(visible);
  if (visible && !everOpened) setEverOpened(true);
  // A native modal draws above the lock screen, so it hides while locked.
  const locked = useAppLocked();

  useEffect(() => {
    if (visible) {
      translateY.value = withTiming(0, { duration: OPEN_MS, easing: Easing.out(Easing.cubic) });
    } else {
      translateY.value = withTiming(SHEET_HEIGHT, { duration: CLOSE_MS, easing: Easing.in(Easing.cubic) });
    }
  }, [visible]);

  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }] }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(translateY.value / SHEET_HEIGHT, 1),
  }));

  const close = () => onClose?.();

  const pan = Gesture.Pan()
    .onUpdate((e) => {
      if (e.translationY > 0) translateY.value = e.translationY;
    })
    .onEnd((e) => {
      if (e.translationY > 160 || e.velocityY > 900) {
        translateY.value = withTiming(SHEET_HEIGHT, { duration: CLOSE_MS, easing: Easing.in(Easing.cubic) });
        runOnJS(close)();
      } else {
        translateY.value = withTiming(0, { duration: CLOSE_MS, easing: Easing.out(Easing.cubic) });
      }
    });

  if (!everOpened) return null;

  return (
    <Modal visible={visible && !locked} transparent animationType="none" onRequestClose={close} statusBarTranslucent>
      <GestureHandlerRootView style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={close}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>

        <Animated.View style={[styles.panel, { height: SHEET_HEIGHT }, panelStyle]}>
          <SafeAreaView edges={['bottom']} style={{ flex: 1 }}>
            <KeyboardAvoidingView behavior={KAV_BEHAVIOR} style={{ flex: 1 }}>
              <GestureDetector gesture={pan}>
                <View style={styles.handleWrap} accessibilityLabel="Drag down to close">
                  <View style={styles.handle} />
                </View>
              </GestureDetector>
              <View style={{ flex: 1 }}>{children}</View>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
};

const styles = themedStyles(() => ({
  backdrop: { backgroundColor: COLORS.overlay },
  panel: {
    position: 'absolute',
    left: SPACING.sm,
    right: SPACING.sm,
    bottom: SPACING.sm,
    backgroundColor: COLORS.bgElevated,
    borderRadius: RADIUS.xxl,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
    ...SHADOWS.sheet,
  },
  handleWrap: {
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
    alignItems: 'center',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.handle,
  },
}));

export default Sheet;
