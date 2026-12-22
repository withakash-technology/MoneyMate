import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function CountdownScreen() {
  return (
    <ToolScreen title="Countdown">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
