'use no memo';
// Drawn by react-native-android-widget, not by React Native: only its own
// components, no hooks, no theme singletons (it also renders headless).
// Never import this file directly; lib/widget loads it when the module exists.
import React from 'react';
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { describeSnapshot } from '../../../lib/widget/snapshot';
import { widgetLink } from '../../../lib/widget/links';

// Matches the app's theme tokens in constants/theme.js.
const PALETTES = {
  dark: { bg: '#1E1717', text: '#F6F1F0', muted: '#AAA09E', quiet: '#31221F' },
  light: { bg: '#FFFFFF', text: '#141414', muted: '#5C5351', quiet: '#F0E6E4' },
};
const PRIMARY = '#F32716';
const ON_PRIMARY = '#FFFFFF';

const action = (label, type, backgroundColor, color) => (
  <FlexWidget
    style={{ flex: 1, height: 44, borderRadius: 14, backgroundColor, justifyContent: 'center', alignItems: 'center' }}
    clickAction="OPEN_URI"
    clickActionData={{ uri: widgetLink(type) }}
    accessibilityLabel={label}
  >
    <TextWidget text={label} maxLines={1} style={{ fontSize: 13, fontWeight: '600', color }} />
  </FlexWidget>
);

export default function MoneyWidget({ snapshot, now, scheme = 'dark' }) {
  const c = PALETTES[scheme] || PALETTES.dark;
  const view = describeSnapshot(snapshot, now);
  return (
    <FlexWidget
      style={{
        width: 'match_parent', height: 'match_parent', flexDirection: 'column', justifyContent: 'space-between',
        padding: 12, borderRadius: 22, backgroundColor: c.bg,
      }}
      clickAction="OPEN_APP"
    >
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', justifyContent: 'space-between' }}>
        <TextWidget text={view.label} maxLines={1} style={{ fontSize: 12, color: c.muted }} />
        {view.note ? <TextWidget text={view.note} maxLines={1} style={{ fontSize: 12, color: c.muted }} /> : null}
      </FlexWidget>
      <TextWidget text={view.value} maxLines={1} truncate="END" style={{ fontSize: 22, fontWeight: '700', color: c.text }} />
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', flexGap: 8 }}>
        {action('Add expense', 'expense', PRIMARY, ON_PRIMARY)}
        {view.showIncome ? action('Add income', 'income', c.quiet, c.text) : null}
      </FlexWidget>
    </FlexWidget>
  );
}
