import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function HouseholdScreen() {
  return (
    <ToolScreen title="Bua, driver, tutor">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
