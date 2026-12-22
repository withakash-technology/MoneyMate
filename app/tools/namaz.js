import React from 'react';
import { ToolScreen } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';

export default function NamazScreen() {
  return (
    <ToolScreen title="Namaz and Sehri">
      <EmptyState icon="construct-outline" title="Coming soon" />
    </ToolScreen>
  );
}
