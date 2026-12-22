import React, { useState } from 'react';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { ToolScreen, Group, ItemRow, FormSheet } from '../../components/tools/ToolKit';
import PersonForm, { BLANK_PERSON, formToPerson } from '../../components/tools/household/PersonForm';
import PersonDetail from '../../components/tools/household/PersonDetail';
import EmptyState from '../../components/ui/EmptyState';
import Button from '../../components/ui/Button';
import { useData } from '../../context/data/DataProvider';
import { useTool } from '../../lib/tools/useTool';
import {
  ABSENCE_KIND, ADVANCE_KIND, PAYMENT_KIND, PERSON_KIND, defaultMonth, monthSummary, roleOf,
} from '../../lib/tools/household';
import { monthDate } from '../../lib/tools/bills-vault';
import { formatMinor } from '../../lib/tools/bazar';
import { fmt } from '../../utils/date';
import { COLORS } from '../../constants/theme';

// The list of people; with ?person=<id> it shows that person's month.
export default function HouseholdScreen() {
  const router = useRouter();
  const { person: personId } = useLocalSearchParams();
  const { settings } = useData();
  const currency = settings?.currency;
  const people = useTool(PERSON_KIND);
  const absences = useTool(ABSENCE_KIND);
  const advances = useTool(ADVANCE_KIND);
  const payments = useTool(PAYMENT_KIND);
  const [form, setForm] = useState(null);

  if (personId) {
    const person = people.items.find((p) => p.id === personId);
    if (person) return <PersonDetail key={person.id} person={person} />;
    return (
      <ToolScreen title="Bua, driver, tutor">
        <EmptyState icon="person-outline" title="Person not found" />
      </ToolScreen>
    );
  }

  const list = [...people.items].sort((a, b) => a.title.localeCompare(b.title));
  const addButton = <Button title="Add a person" onPress={() => setForm(BLANK_PERSON)} />;

  return (
    <ToolScreen title="Bua, driver, tutor" footer={list.length ? addButton : null}>
      {list.length ? (
        <Group>
          {list.map((p) => {
            const month = defaultMonth(p, payments.items);
            const s = monthSummary({ person: p, month, absences: absences.items, advances: advances.items, payments: payments.items });
            const role = roleOf(p.data.role);
            const name = fmt(monthDate(month), 'MMMM');
            return (
              <ItemRow
                key={p.id}
                icon={role.icon}
                title={p.title}
                subtitle={`${role.label}. ${s.payment ? `${name} paid` : `${name} to pay`}`}
                value={formatMinor(s.payment ? s.payment.data.amount_minor : s.payable, currency)}
                valueColor={s.payment ? COLORS.success : undefined}
                onPress={() => router.push({ pathname: '/tools/household', params: { person: p.id } })}
              />
            );
          })}
        </Group>
      ) : (
        <EmptyState
          icon="people-outline"
          title="No one added yet"
          subtitle="Track salary, advances and absent days for the people you pay every month."
          action={addButton}
        />
      )}

      <FormSheet
        visible={!!form}
        title="Add a person"
        onClose={() => setForm(null)}
        onSubmit={() => people.add(formToPerson(form))}
      >
        <PersonForm value={form} onChange={setForm} />
      </FormSheet>
    </ToolScreen>
  );
}
