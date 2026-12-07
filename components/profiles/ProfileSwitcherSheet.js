import React from 'react';
import { ScrollView } from 'react-native';
import { SPACING } from '../../constants/theme';
import Sheet from '../ui/Sheet';
import SheetHeader from '../ui/SheetHeader';
import ProfileList from './ProfileList';

// Home chip -> quick switcher. The list itself is the same one Settings shows.
const ProfileSwitcherSheet = ({ visible, onClose }) => (
  <Sheet visible={visible} onClose={onClose}>
    <SheetHeader title="Switch profile" subtitle="Each profile keeps its own transactions and budget" onClose={onClose} />
    <ScrollView contentContainerStyle={{ paddingBottom: SPACING.huge }} showsVerticalScrollIndicator={false}>
      <ProfileList onSwitched={onClose} />
    </ScrollView>
  </Sheet>
);

export default ProfileSwitcherSheet;
