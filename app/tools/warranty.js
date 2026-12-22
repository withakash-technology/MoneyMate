import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function WarrantyScreen() {
  return (
    <ToolScreen title="Warranty box">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
