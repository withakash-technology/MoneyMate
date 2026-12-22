import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function WidgetScreen() {
  return (
    <ToolScreen title="Home widget">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
