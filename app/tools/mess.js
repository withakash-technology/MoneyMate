import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function MessScreen() {
  return (
    <ToolScreen title="Mess and tour">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
