import React from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import PageHeader from '../../components/ui/PageHeader';
import ProfileList from '../../components/profiles/ProfileList';

// Settings > Profiles: every profile in one list, with add and edit.
export default function ProfilesPage() {
  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }}>
        <PageHeader title="Profiles" />
        <ScrollView contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge }}>
          <ProfileList />
        </ScrollView>
      </SafeAreaView>
    </GradientBackground>
  );
}
