import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function BazarScreen() {
  return (
    <ToolScreen title="Bazar list">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
