import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ToolScreen, Group, ItemRow } from '../../components/tools/ToolKit';
import Result from '../../components/tools/calculators/Result';
import { StationField, StationSheet } from '../../components/tools/metro-fare/StationPicker';
import { STATIONS, getFare, CHECKED_ON, PASS_DISCOUNT_PERCENT } from '../../lib/tools/metro-fare';
import { formatAmount } from '../../utils/currency';
import { hLight } from '../../utils/haptics';
import { COLORS, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';

// Metro fares are always in taka, whatever currency the app uses.
const taka = (n) => formatAmount(n, 'BDT');
const range = (low, high) => (high ? `${taka(low)} or ${taka(high)}` : taka(low));

export default function MetroFareScreen() {
  const [from, setFrom] = useState(STATIONS[0].id);
  const [to, setTo] = useState(STATIONS[STATIONS.length - 1].id);
  const [picking, setPicking] = useState(null); // 'from' | 'to'

  const result = getFare(from, to);
  const fromName = STATIONS.find((s) => s.id === from).name;

  const swap = () => {
    hLight();
    setFrom(to);
    setTo(from);
  };

  const select = (id) => {
    if (picking === 'from') setFrom(id);
    else setTo(id);
    setPicking(null);
  };

  return (
    <ToolScreen title="Metro fare">
      <View style={styles.pickers}>
        <View style={{ flex: 1, gap: SPACING.sm }}>
          <StationField label="From" stationId={from} onPress={() => setPicking('from')} />
          <StationField label="To" stationId={to} onPress={() => setPicking('to')} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Swap stations" onPress={swap} style={styles.swap}>
          <Ionicons name="swap-vertical" size={22} color={COLORS.textPrimary} />
        </Pressable>
      </View>

      {result ? (
        <Result
          title="Single journey ticket"
          headline={range(result.fare, result.highFare)}
          rows={[
            { label: `MRT Pass or Rapid Pass (${PASS_DISCOUNT_PERCENT}% off)`, value: range(result.passFare, result.highPassFare), strong: true },
            { label: 'Stops', value: String(result.stops) },
          ]}
          note={result.highFare ? 'Sources disagree on this fare. Check the fare board at the station.' : null}
        />
      ) : (
        <Result title="Single journey ticket" note="Pick two different stations." />
      )}

      <Group title={`All stations, fare from ${fromName}`}>
        {STATIONS.map((s) => {
          const f = getFare(from, s.id);
          return (
            <ItemRow
              key={s.id}
              title={s.name}
              subtitle={s.id === from ? 'Start' : s.id === to ? 'Destination' : null}
              value={f ? range(f.fare, f.highFare) : null}
              onPress={s.id === from ? undefined : () => setTo(s.id)}
            />
          );
        })}
      </Group>

      <Text style={TEXT_STYLES.bodySmall}>
        MRT Line 6 fares, checked {CHECKED_ON}. Source: the DMTCL fare chart (notice of 8 September 2022) as republished by MetroPoth (metropoth.com) and RailMate BD (railmatebd.com). The official DMTCL page could not be opened to confirm it, so the station fare board is final.
      </Text>
      <Text style={[TEXT_STYLES.bodySmall, { marginTop: SPACING.sm }]}>
        Kamalapur is not listed because it was not open on that date. Reports differ on when it will open.
      </Text>

      <StationSheet
        visible={!!picking}
        title={picking === 'from' ? 'From station' : 'To station'}
        selected={picking === 'from' ? from : to}
        onSelect={select}
        onClose={() => setPicking(null)}
      />
    </ToolScreen>
  );
}

const styles = themedStyles(() => ({
  pickers: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginBottom: SPACING.lg },
  swap: {
    width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface,
  },
}));
