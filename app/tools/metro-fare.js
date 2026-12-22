import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function MetroFareScreen() {
  return (
    <ToolScreen title="Metro fare">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
