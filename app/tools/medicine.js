import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function MedicineScreen() {
  return (
    <ToolScreen title="Medicine">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
