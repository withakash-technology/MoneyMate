import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function CalculatorsScreen() {
  return (
    <ToolScreen title="Calculators">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
