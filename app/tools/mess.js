import React, { useState } from 'react';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { ToolScreen, Group, ItemRow, FormSheet } from '../../components/tools/ToolKit';
import GroupForm, { blankGroup, formToGroup } from '../../components/tools/mess/GroupForm';
import GroupDetail from '../../components/tools/mess/GroupDetail';
import EmptyState from '../../components/ui/EmptyState';
import Button from '../../components/ui/Button';
import { useData } from '../../context/data/DataProvider';
import { useTool } from '../../lib/tools/useTool';
import { EXPENSE_KIND, GROUP_KIND, groupSummary } from '../../lib/tools/mess';
import { formatMinor } from '../../lib/tools/bazar';

// The list of groups; with ?group=<id> it shows that group. Nothing here
// touches wallets, transactions or Dena-Paona.
export default function MessScreen() {
  const router = useRouter();
  const { group: groupId } = useLocalSearchParams();
  const { settings } = useData();
  const currency = settings?.currency;
  const groups = useTool(GROUP_KIND);
  const expenses = useTool(EXPENSE_KIND);
  const [form, setForm] = useState(null);

  if (groupId) {
    const group = groups.items.find((g) => g.id === groupId);
    if (group) return <GroupDetail key={group.id} group={group} />;
    return (
      <ToolScreen title="Mess and tour">
        <EmptyState icon="restaurant-outline" title="Group not found" />
      </ToolScreen>
    );
  }

  const addButton = <Button title="New group" onPress={() => setForm(blankGroup())} />;

  return (
    <ToolScreen title="Mess and tour" footer={groups.items.length ? addButton : null}>
      {groups.items.length ? (
        <Group>
          {groups.items.map((g) => {
            const summary = groupSummary(g, expenses.items.filter((e) => e.data.group_id === g.id));
            return (
              <ItemRow
                key={g.id}
                icon={g.data.type === 'tour' ? 'bus-outline' : 'restaurant-outline'}
                title={g.title}
                subtitle={`${g.data.members.length} members`}
                value={formatMinor(summary.total, currency)}
                onPress={() => router.push({ pathname: '/tools/mess', params: { group: g.id } })}
              />
            );
          })}
        </Group>
      ) : (
        <EmptyState
          icon="restaurant-outline"
          title="No groups yet"
          subtitle="Split mess or tour costs and see who pays whom."
          action={addButton}
        />
      )}

      <FormSheet visible={!!form} title="New group" onClose={() => setForm(null)} onSubmit={() => groups.add(formToGroup(form))}>
        <GroupForm value={form} onChange={setForm} />
      </FormSheet>
    </ToolScreen>
  );
}
