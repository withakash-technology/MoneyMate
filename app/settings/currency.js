import React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { SPACING } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import PageHeader from '../../components/ui/PageHeader';
import Chip from '../../components/ui/Chip';
import { useData } from '../../context/data/DataProvider';
import { CURRENCY_OPTIONS } from '../../utils/currency';

export default function CurrencyPage() {
  const router = useRouter();
  const { settings, updateSettings } = useData();

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }}>
        <PageHeader title="Currency" />
        <ScrollView contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm }}>
            {CURRENCY_OPTIONS.map((c) => (
              <Chip
                key={c.code}
                label={`${c.code} ${c.symbol}`}
                selected={settings.currency === c.code}
                onPress={async () => { await updateSettings({ currency: c.code }); router.back(); }}
              />
            ))}
          </View>
        </ScrollView>
      </SafeAreaView>
    </GradientBackground>
  );
}
