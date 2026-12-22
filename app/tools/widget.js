import React, { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { Group, ToolScreen } from '../../components/tools/ToolKit';
import Button from '../../components/ui/Button';
import Toggle from '../../components/ui/Toggle';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../context/AuthContext';
import { isWidgetAvailable, pinWidget } from '../../lib/widget';
import { getWidgetPrefs, setShowAmounts, showsAmounts } from '../../lib/widget/prefs';
import { COLORS, FONT, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';
import { logError } from '../../lib/log';

const STEPS = [
  'Press and hold an empty spot on your home screen.',
  'Tap Widgets and find MoneyMate.',
  'Drag the widget to where you want it.',
];

export default function WidgetScreen() {
  const { user } = useAuth();
  const { show } = useToast();
  const [prefs, setPrefs] = useState(null);
  const available = isWidgetAvailable();
  const amounts = showsAmounts(prefs, user?.id);

  useEffect(() => {
    let live = true;
    getWidgetPrefs().then((p) => { if (live) setPrefs(p); });
    return () => { live = false; };
  }, []);

  // WidgetSync hears the change and redraws the widget.
  const toggle = async () => {
    try {
      setPrefs(await setShowAmounts(user?.id, !amounts));
    } catch (e) {
      logError('widget.toggle', e);
      show('Could not save', { variant: 'error' });
    }
  };

  const addWidget = async () => {
    if (!(await pinWidget())) show('Your phone cannot add it from here. Use the steps below.', { variant: 'info' });
  };

  return (
    <ToolScreen title="Home widget">
      <Group padded>
        <Text style={TEXT_STYLES.h2}>Add money from your home screen</Text>
        <Text style={styles.text}>
          The widget has Add expense and Add income buttons, and can show what you spent today.
        </Text>
        {available ? (
          <Button title="Add to home screen" onPress={addWidget} style={{ marginTop: SPACING.lg }} />
        ) : (
          <Text style={styles.notice}>
            {Platform.OS === 'android'
              ? 'The widget needs the installed MoneyMate app. It does not work in Expo Go.'
              : 'The widget is only available on Android phones.'}
          </Text>
        )}
      </Group>

      <Group>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: amounts, disabled: !prefs }}
          accessibilityLabel="Show amounts on widget"
          onPress={toggle}
          disabled={!prefs}
          style={styles.row}
        >
          <View style={{ flex: 1, marginRight: SPACING.md }}>
            <Text style={styles.rowTitle}>Show amounts on widget</Text>
            <Text style={styles.rowSub}>
              Anyone who can see your home screen can read them, even with app lock on.
            </Text>
          </View>
          <Toggle value={amounts} onChange={toggle} disabled={!prefs} />
        </Pressable>
      </Group>

      <Group padded title="Add it yourself">
        {STEPS.map((step, i) => (
          <Text key={step} style={styles.step}>{i + 1}. {step}</Text>
        ))}
      </Group>
    </ToolScreen>
  );
}

const styles = themedStyles(() => ({
  text: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14, lineHeight: 20, marginTop: SPACING.sm },
  notice: { color: COLORS.warning, fontFamily: FONT.medium, fontSize: 13, marginTop: SPACING.md },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 62, padding: SPACING.lg },
  rowTitle: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 },
  rowSub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, lineHeight: 17, marginTop: 2 },
  step: { color: COLORS.textPrimary, fontFamily: FONT.regular, fontSize: 14, lineHeight: 22, marginBottom: SPACING.xs },
}));
