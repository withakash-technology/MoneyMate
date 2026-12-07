import React from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import PageHeader from '../../components/ui/PageHeader';
import RemindersSection from '../../components/settings/RemindersSection';
import { Section, Row, RowToggle } from '../../components/settings/rows';

// Settings > Reminders: daily log reminder, bill and debt reminders, and the
// monthly summary.
export default function RemindersPage() {
  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }}>
        <PageHeader title="Reminders" />
        <ScrollView contentContainerStyle={{ paddingBottom: SPACING.huge }}>
          <RemindersSection Section={Section} Row={Row} RowToggle={RowToggle} />
        </ScrollView>
      </SafeAreaView>
    </GradientBackground>
  );
}
