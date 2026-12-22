import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function EmergencyScreen() {
  return (
    <ToolScreen title="Emergency card">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
