import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { ToolScreen, Group, FormSheet } from '../../components/tools/ToolKit';
import QuickAdd from '../../components/tools/bazar/QuickAdd';
import BazarRow from '../../components/tools/bazar/BazarRow';
import EmptyState from '../../components/ui/EmptyState';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { useData } from '../../context/data/DataProvider';
import { useTool } from '../../lib/tools/useTool';
import { BAZAR_KIND, boughtSummary, expenseParams, formatMinor, optionalAmount, sortBazar } from '../../lib/tools/bazar';
import { Alert } from '../../lib/alert';
import { logError } from '../../lib/log';
import { toInputText } from '../../lib/money';
import { COLORS, FONT, SPACING, themedStyles } from '../../constants/theme';

export default function BazarScreen() {
  const router = useRouter();
  const { show } = useToast();
  const { settings } = useData();
  const currency = settings?.currency;
  const { items, add, update, remove } = useTool(BAZAR_KIND);
  const [edit, setEdit] = useState(null);

  const list = sortBazar(items);
  const { count, unpriced, total } = boughtSummary(items);

  const fail = (e) => { logError('bazar.write', e); show('Could not save', { variant: 'error' }); };

  const save = async () => {
    const title = edit.title.trim();
    if (!title) throw new Error('Write what to buy');
    const amount = optionalAmount(edit.price);
    if (!amount.ok) throw new Error('Enter a valid price');
    await update(edit.id, { title, data: { qty: edit.qty.trim(), price_minor: amount.minor } });
  };

  const clearBought = () => {
    Alert.alert('Clear bought items?', `${count} ticked ${count === 1 ? 'item' : 'items'} will be deleted.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: async () => {
          try {
            for (const item of items.filter((i) => i.data.bought)) await remove(item.id);
          } catch (e) {
            fail(e);
          }
        },
      },
    ]);
  };

  const footer = count ? (
    <View>
      <View style={styles.totalRow}>
        <Text style={styles.totalLabel}>Bought ({count})</Text>
        <Text style={styles.total}>{formatMinor(total, currency)}</Text>
      </View>
      {unpriced ? <Text style={styles.note}>{unpriced} without a price</Text> : null}
      {total > 0 ? (
        <Button title="Add as expense" onPress={() => router.push({ pathname: '/add-transaction', params: expenseParams(total, 'Bazar') })} />
      ) : null}
      <Pressable accessibilityRole="button" onPress={clearBought} style={styles.clear}>
        <Text style={styles.clearText}>Clear bought</Text>
      </Pressable>
    </View>
  ) : null;

  return (
    <ToolScreen title="Bazar list" footer={footer}>
      <QuickAdd onAdd={({ title, qty, price_minor }) => add({ title, data: { qty, price_minor, bought: false } })} />
      {list.length ? (
        <Group>
          {list.map((item) => (
            <BazarRow
              key={item.id}
              title={item.title}
              qty={item.data.qty}
              price={item.data.price_minor > 0 ? formatMinor(item.data.price_minor, currency) : ''}
              bought={!!item.data.bought}
              onToggle={() => update(item.id, { data: { bought: !item.data.bought } }).catch(fail)}
              onEdit={() => setEdit({
                id: item.id,
                title: item.title,
                qty: item.data.qty || '',
                price: item.data.price_minor != null ? toInputText(item.data.price_minor) : '',
              })}
            />
          ))}
        </Group>
      ) : (
        <EmptyState icon="cart-outline" title="Your list is empty" subtitle="Type an item above and press the plus button." />
      )}

      <FormSheet
        visible={!!edit}
        title="Edit item"
        onClose={() => setEdit(null)}
        onSubmit={save}
        onDelete={() => remove(edit.id)}
      >
        <Input variant="surface" label="Item" value={edit?.title || ''} onChangeText={(title) => setEdit((s) => ({ ...s, title }))} />
        <Input variant="surface" label="Quantity" value={edit?.qty || ''} onChangeText={(qty) => setEdit((s) => ({ ...s, qty }))} />
        <Input variant="surface" label="Price" keyboardType="decimal-pad" value={edit?.price || ''} onChangeText={(price) => setEdit((s) => ({ ...s, price }))} />
      </FormSheet>
    </ToolScreen>
  );
}

const styles = themedStyles(() => ({
  totalRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: SPACING.sm },
  totalLabel: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 14 },
  total: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 20 },
  note: { color: COLORS.textMuted, fontFamily: FONT.regular, fontSize: 12, marginBottom: SPACING.sm },
  clear: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  clearText: { color: COLORS.danger, fontFamily: FONT.medium, fontSize: 14 },
}));
