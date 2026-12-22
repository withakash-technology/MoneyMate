import React, { useState } from 'react';
import { View, Text, Pressable, Share } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ToolScreen, Group, ItemRow, FormSheet } from '../ToolKit';
import GroupForm, { formToGroup, groupToForm } from './GroupForm';
import ExpenseForm, { blankExpense, expenseToForm, formToExpense } from './ExpenseForm';
import MealsForm, { formToMeals, mealsToForm } from './MealsForm';
import Button from '../../ui/Button';
import EmptyState from '../../ui/EmptyState';
import { useToast } from '../../ui/Toast';
import { useData } from '../../../context/data/DataProvider';
import { useTool } from '../../../lib/tools/useTool';
import { EXPENSE_KIND, GROUP_KIND, groupSummary, mealText, mealsLabel, settle, shareText } from '../../../lib/tools/mess';
import { formatMinor } from '../../../lib/tools/bazar';
import { logError } from '../../../lib/log';
import { fmt } from '../../../utils/date';
import { COLORS, FONT, SPACING, themedStyles } from '../../../constants/theme';

const GroupDetail = ({ group }) => {
  const router = useRouter();
  const { show } = useToast();
  const { settings } = useData();
  const currency = settings?.currency;
  const groups = useTool(GROUP_KIND);
  const allExpenses = useTool(EXPENSE_KIND);
  const [expense, setExpense] = useState(null);
  const [meals, setMeals] = useState(null);
  const [form, setForm] = useState(null);

  const expenses = allExpenses.items.filter((e) => e.data.group_id === group.id);
  const summary = groupSummary(group, expenses);
  const transfers = settle(summary.rows);
  const names = new Map(group.data.members.map((m) => [m.id, m.name]));
  const money = (m) => formatMinor(m, currency);
  const isMess = group.data.type === 'mess';

  const share = async () => {
    try {
      await Share.share({ message: shareText(group, expenses, currency) });
    } catch (e) {
      logError('mess.share', e);
      show('Could not share', { variant: 'error' });
    }
  };

  const saveExpense = async () => {
    const next = formToExpense(expense, group);
    if (expense.id) await allExpenses.update(expense.id, next);
    else await allExpenses.add(next);
  };

  const removeGroup = async () => {
    for (const e of expenses) await allExpenses.remove(e.id);
    await groups.remove(group.id);
    router.back();
  };

  const headerButtons = (
    <View style={{ flexDirection: 'row' }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Share summary" onPress={share} style={styles.headerButton}>
        <Ionicons name="share-social-outline" size={22} color={COLORS.textPrimary} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Edit group" onPress={() => setForm(groupToForm(group))} style={styles.headerButton}>
        <Ionicons name="create-outline" size={22} color={COLORS.textPrimary} />
      </Pressable>
    </View>
  );

  return (
    <ToolScreen title={group.title} right={headerButtons} footer={<Button title="Add expense" onPress={() => setExpense(blankExpense(group))} />}>
      <Group padded>
        <Text style={styles.sub}>Total spent</Text>
        <Text style={styles.total}>{money(summary.total)}</Text>
        {summary.totalMeals ? <Text style={styles.sub}>{mealsLabel(summary.totalMeals)}, meal rate {money(summary.mealRate)}</Text> : null}
        {summary.unsplitMeal ? <Text style={styles.warn}>Meal cost of {money(summary.unsplitMeal)} is not split yet. Add meal counts.</Text> : null}
        {summary.skipped ? <Text style={styles.warn}>{summary.skipped} expense(s) left out: the member is missing. Edit them to fix.</Text> : null}
      </Group>

      <Group title="Who pays whom">
        {transfers.length ? (
          transfers.map((t) => (
            <ItemRow key={`${t.from}-${t.to}`} title={`${names.get(t.from)} pays ${names.get(t.to)}`} value={money(t.amount)} />
          ))
        ) : (
          <Text style={styles.none}>Nothing to settle</Text>
        )}
      </Group>

      <Group title="Balances">
        {summary.rows.map((r) => (
          <ItemRow
            key={r.id}
            title={r.name}
            subtitle={`Paid ${money(r.paid)}, share ${money(r.share)}`}
            value={r.balance > 0 ? `Gets ${money(r.balance)}` : r.balance < 0 ? `Owes ${money(-r.balance)}` : 'Even'}
            valueColor={r.balance > 0 ? COLORS.success : r.balance < 0 ? COLORS.danger : undefined}
          />
        ))}
      </Group>

      {isMess ? (
        <Group title="Meals">
          {summary.totalMeals ? summary.rows.map((r) => <ItemRow key={r.id} title={r.name} value={mealText(r.meals)} />) : null}
          <Pressable accessibilityRole="button" onPress={() => setMeals(mealsToForm(group))} style={styles.addRow}>
            <Text style={styles.addText}>{summary.totalMeals ? 'Update meal counts' : 'Add meal counts (optional)'}</Text>
          </Pressable>
        </Group>
      ) : null}

      {expenses.length ? (
        <Group title="Expenses">
          {expenses.map((e) => (
            <ItemRow
              key={e.id}
              title={e.title}
              subtitle={`${names.get(e.data.payer_id) || 'Unknown'} paid, ${e.data.by_meals ? 'by meals' : `shared by ${e.data.split_ids.length}`}, ${fmt(e.created_at, 'd MMM')}`}
              value={money(e.data.amount_minor)}
              onPress={() => setExpense(expenseToForm(e))}
            />
          ))}
        </Group>
      ) : (
        <EmptyState icon="receipt-outline" title="No expenses yet" subtitle="Add who paid for what, then share the result." />
      )}

      <FormSheet
        visible={!!expense}
        title={expense?.id ? 'Edit expense' : 'Add expense'}
        onClose={() => setExpense(null)}
        onSubmit={saveExpense}
        onDelete={expense?.id ? () => allExpenses.remove(expense.id) : undefined}
      >
        <ExpenseForm group={group} value={expense} onChange={setExpense} />
      </FormSheet>

      <FormSheet visible={!!meals} title="Meal counts" onClose={() => setMeals(null)} onSubmit={() => groups.update(group.id, { data: { meals: formToMeals(meals) } })}>
        <MealsForm group={group} value={meals} onChange={setMeals} />
      </FormSheet>

      <FormSheet
        visible={!!form}
        title="Edit group"
        onClose={() => setForm(null)}
        onSubmit={() => groups.update(group.id, formToGroup(form, group, expenses))}
        onDelete={removeGroup}
        deleteMessage="Every expense in this group is deleted too."
      >
        <GroupForm value={form} onChange={setForm} />
      </FormSheet>
    </ToolScreen>
  );
};

const styles = themedStyles(() => ({
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13 },
  total: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 28, marginVertical: SPACING.xs },
  warn: { color: COLORS.warning, fontFamily: FONT.medium, fontSize: 13, marginTop: SPACING.sm },
  none: { color: COLORS.textMuted, fontFamily: FONT.regular, fontSize: 13, padding: SPACING.lg },
  addRow: { minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  addText: { color: COLORS.primary, fontFamily: FONT.semibold, fontSize: 14 },
}));

export default GroupDetail;
