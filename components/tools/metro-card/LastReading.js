import React from 'react';
import { Text, View } from 'react-native';
import { Group, ItemRow } from '../ToolKit';
import { COLORS, FONT, SPACING, TEXT_STYLES, themedStyles } from '../../../constants/theme';
import { tripTitle } from '../../../lib/tools/metro-card';
import { toDisplayNumber } from '../../../lib/money';
import { formatAmount } from '../../../utils/currency';
import { fmt } from '../../../utils/date';

// The card is always in taka.
const taka = (minor) => formatAmount(toDisplayNumber(minor), 'BDT');

const change = (minor) => (minor > 0 ? `+${taka(minor)}` : taka(minor));

// The saved `metro_scan` data: balance, then the trips, newest first.
export default function LastReading({ data }) {
  const trips = data?.trips || [];
  const known = Number.isInteger(data?.balance_minor);
  return (
    <View>
      <Group padded title="Last reading">
        <Text style={styles.caption}>Balance</Text>
        <Text style={known ? styles.balance : styles.unknown}>{known ? taka(data.balance_minor) : 'Could not be read'}</Text>
        {data?.read_at ? <Text style={styles.caption}>Read {fmt(data.read_at, 'd MMM yyyy, h:mm a')}</Text> : null}
        {data?.partial ? <Text style={styles.warning}>Some records on the card could not be read.</Text> : null}
      </Group>
      {trips.length ? (
        <Group title="Recent activity">
          {trips.map((trip, i) => (
            <ItemRow
              key={`${trip.at}-${i}`}
              title={tripTitle(trip)}
              subtitle={`${fmt(trip.at, 'd MMM yyyy, h a')} · balance ${taka(trip.balance_minor)}`}
              value={Number.isInteger(trip.amount_minor) ? change(trip.amount_minor) : null}
              valueColor={trip.amount_minor > 0 ? COLORS.income : undefined}
            />
          ))}
        </Group>
      ) : null}
    </View>
  );
}

const styles = themedStyles(() => ({
  caption: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13 },
  balance: { color: COLORS.textPrimary, fontFamily: FONT.bold, fontSize: 36, marginVertical: SPACING.xs },
  unknown: { ...TEXT_STYLES.h2, marginVertical: SPACING.xs },
  warning: { color: COLORS.warning, fontFamily: FONT.medium, fontSize: 13, marginTop: SPACING.sm },
}));
