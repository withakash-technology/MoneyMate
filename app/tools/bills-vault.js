import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function BillsVaultScreen() {
  return (
    <ToolScreen title="Bill vault">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
