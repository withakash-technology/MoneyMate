import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function DocumentsScreen() {
  return (
    <ToolScreen title="Document expiry">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
