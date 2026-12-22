import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function BikeScreen() {
  return (
    <ToolScreen title="Bike log">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
