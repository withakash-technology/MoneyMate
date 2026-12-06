import React, { useEffect, useState } from 'react';
import { Modal, View, Text, Pressable, StyleSheet } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { COLORS, FONT, RADIUS, SPACING, SHADOWS, themedStyles } from '../../constants/theme';
import { subscribeAlert, getActiveAlert } from '../../lib/alert';
import { hLight } from '../../utils/haptics';

// Themed replacement for the system alert. Mount once (root layout).
const DialogHost = () => {
  const [alert, setAlert] = useState(getActiveAlert());
  useEffect(() => subscribeAlert(setAlert), []);

  if (!alert) return null;
  const dismiss = () => {
    const cancel = alert.buttons.find((b) => b.style === 'cancel');
    (alert.onPick || (() => {}))(cancel || null);
  };

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={dismiss}>
      <Animated.View entering={FadeIn.duration(160)} style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} accessibilityRole="button" accessibilityLabel="Dismiss" />
        <Animated.View entering={ZoomIn.duration(200)} style={[styles.card, SHADOWS.card]}>
          <Text style={styles.title}>{alert.title}</Text>
          {alert.message ? <Text style={styles.message}>{alert.message}</Text> : null}
          <View style={styles.buttons}>
            {alert.buttons.map((b, i) => {
              const destructive = b.style === 'destructive';
              const cancel = b.style === 'cancel';
              const primary = !destructive && !cancel && i === alert.buttons.length - 1;
              return (
                <Pressable
                  key={`${b.text}-${i}`}
                  accessibilityRole="button"
                  onPress={() => { hLight(); alert.onPick(b); }}
                  android_ripple={{ color: `${COLORS.primary}22` }}
                  style={({ pressed }) => [
                    styles.button,
                    primary && { backgroundColor: COLORS.primary },
                    destructive && { backgroundColor: `${COLORS.danger}1F` },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Text
                    style={[
                      styles.buttonText,
                      primary && { color: COLORS.textOnPrimary },
                      destructive && { color: COLORS.danger },
                      cancel && { color: COLORS.textSecondary },
                    ]}
                  >
                    {b.text}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
};

const styles = themedStyles(() => ({
  backdrop: { flex: 1, backgroundColor: COLORS.overlay, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl },
  card: {
    width: '100%', maxWidth: 380, backgroundColor: COLORS.surfaceElevated, borderRadius: RADIUS.xl,
    borderWidth: 1, borderColor: COLORS.border, padding: SPACING.xl,
  },
  title: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 18, marginBottom: SPACING.sm },
  message: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14, lineHeight: 20, marginBottom: SPACING.lg },
  buttons: { gap: SPACING.sm },
  button: { height: 48, borderRadius: RADIUS.lg, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.border },
  buttonText: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15 },
}));

export default DialogHost;
