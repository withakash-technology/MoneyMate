import React, { useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { ToolScreen, FormSheet } from '../../components/tools/ToolKit';
import BillCard from '../../components/tools/bills-vault/BillCard';
import BillForm from '../../components/tools/bills-vault/BillForm';
import EmptyState from '../../components/ui/EmptyState';
import Button from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { useData } from '../../context/data/DataProvider';
import { useTool } from '../../lib/tools/useTool';
import { BILL_KIND, monthDate, parseDay, sortBills, withPaid, withoutPaid } from '../../lib/tools/bills-vault';
import { expenseParams, formatMinor, optionalAmount } from '../../lib/tools/bazar';
import { logError } from '../../lib/log';
import { toInputText } from '../../lib/money';
import { fmt } from '../../utils/date';

const BLANK = { id: null, title: '', type: 'electricity', account_no: '', due_day: '', amount: '' };

export default function BillsVaultScreen() {
  const router = useRouter();
  const { show } = useToast();
  const { settings } = useData();
  const currency = settings?.currency;
  const { items, add, update, remove } = useTool(BILL_KIND);
  const [form, setForm] = useState(null);
  const busy = useRef(false);

  const bills = sortBills(items);

  const save = async () => {
    const title = form.title.trim();
    if (!title) throw new Error('Enter the biller name');
    const dueDay = parseDay(form.due_day);
    if (!dueDay) throw new Error('Enter a due day from 1 to 31');
    const amount = optionalAmount(form.amount);
    if (!amount.ok) throw new Error('Enter a valid amount');
    const data = { type: form.type, account_no: form.account_no.trim(), due_day: dueDay, amount_minor: amount.minor };
    if (form.id) await update(form.id, { title, data });
    else await add({ title, data: { ...data, paid: [] } });
  };

  const setPaid = async (bill, paid, then) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await update(bill.id, { data: { paid } });
      then?.();
    } catch (e) {
      logError('billsVault.paid', e);
      show('Could not save', { variant: 'error' });
    } finally {
      busy.current = false;
    }
  };

  const open = (bill) => setForm({
    id: bill.id,
    title: bill.title,
    type: bill.data.type,
    account_no: bill.data.account_no || '',
    due_day: String(bill.data.due_day),
    amount: bill.data.amount_minor != null ? toInputText(bill.data.amount_minor) : '',
  });

  const addButton = <Button title="Add a bill" onPress={() => setForm(BLANK)} />;

  return (
    <ToolScreen title="Bill vault" footer={bills.length ? addButton : null}>
      {bills.length ? (
        bills.map(({ bill, status }) => (
          <BillCard
            key={bill.id}
            bill={bill}
            status={status}
            amount={bill.data.amount_minor > 0 ? formatMinor(bill.data.amount_minor, currency) : ''}
            onEdit={() => open(bill)}
            onMarkPaid={() => setPaid(bill, withPaid(bill.data.paid, status.month), () => show(`Marked paid for ${fmt(monthDate(status.month), 'MMMM')}`, { variant: 'success' }))}
            onPay={() => setPaid(bill, withPaid(bill.data.paid, status.month), () => router.push({
              pathname: '/add-transaction',
              params: expenseParams(bill.data.amount_minor, bill.title),
            }))}
            onUndo={() => setPaid(bill, withoutPaid(bill.data.paid, status.month))}
          />
        ))
      ) : (
        <EmptyState
          icon="file-tray-full-outline"
          title="No bills saved"
          subtitle="Keep meter and account numbers here and get a reminder before the due day."
          action={addButton}
        />
      )}

      <FormSheet
        visible={!!form}
        title={form?.id ? 'Edit bill' : 'Add a bill'}
        onClose={() => setForm(null)}
        onSubmit={save}
        onDelete={form?.id ? () => remove(form.id) : undefined}
      >
        <BillForm value={form} onChange={setForm} />
      </FormSheet>
    </ToolScreen>
  );
}
