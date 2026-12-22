import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function MetroCardScreen() {
  return (
    <ToolScreen title="Metro card">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
