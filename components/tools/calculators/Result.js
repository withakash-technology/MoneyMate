import React from 'react';
import { View, Text } from 'react-native';
import { Group } from '../ToolKit';
import { COLORS, FONT, SPACING, TEXT_STYLES, themedStyles } from '../../../constants/theme';
import { formatAmount } from '../../../utils/currency';
import { toDisplayNumber } from '../../../lib/money';

// Money from minor units; paisa are shown only when there are any.
export const formatMinor = (minor, currency) =>
  formatAmount(toDisplayNumber(minor), currency, { decimals: minor % 100 ? 2 : 0 });

// One big answer with its working underneath.
// rows: [{ label, value, strong? }]
const Result = ({ title, headline, rows = [], note }) => (
  <Group title={title} padded>
    {headline ? <Text style={styles.headline} selectable>{headline}</Text> : null}
    {rows.map((r) => (
      <View key={r.label} style={styles.row} accessible accessibilityLabel={`${r.label}, ${r.value}`}>
        <Text style={[styles.label, r.strong && styles.strong]}>{r.label}</Text>
        <Text style={[styles.value, r.strong && styles.strong]} selectable>{r.value}</Text>
      </View>
    ))}
    {note ? <Text style={[TEXT_STYLES.caption, { marginTop: SPACING.sm }]}>{note}</Text> : null}
  </Group>
);

const styles = themedStyles(() => ({
  headline: { ...TEXT_STYLES.amountLarge, marginBottom: SPACING.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingVertical: 6 },
  label: { flex: 1, paddingRight: SPACING.md, color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 14 },
  value: { flexShrink: 1, textAlign: 'right', color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 14 },
  strong: { color: COLORS.textPrimary, fontFamily: FONT.semibold },
}));

export default Result;
