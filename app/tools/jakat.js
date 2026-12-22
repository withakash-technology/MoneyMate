import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Text } from 'react-native';
import { ToolScreen, Group } from '../../components/tools/ToolKit';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import ChipRow from '../../components/tools/calculators/ChipRow';
import Working from '../../components/tools/jakat/Working';
import { useData, useFeature } from '../../context/data/DataProvider';
import { useTool } from '../../lib/tools/useTool';
import { calculateJakat, toForm, walletTotals, DEFAULT_FORM } from '../../lib/tools/jakat';
import { parseAmountInput, toInputText } from '../../lib/money';
import { parseNumber } from '../../lib/tools/calculators';
import { logError } from '../../lib/log';
import { SPACING, TEXT_STYLES } from '../../constants/theme';

const UNITS = [{ value: 'bhori', label: 'Bhori' }, { value: 'gram', label: 'Gram' }];
const BASES = [{ value: 'silver', label: 'Silver' }, { value: 'gold', label: 'Gold' }];

const NOTE = 'This is an estimate. Jakat is due when wealth stays at or above nisab for a lunar year. Please confirm with a scholar, especially about jewellery in use, business goods, investments and loans.';

export default function JakatScreen() {
  const { settings } = useData();
  const { data: walletData } = useFeature('wallets');
  const { items, add, update, ready } = useTool('jakat_inputs');
  const toast = useToast();

  const [form, setForm] = useState(DEFAULT_FORM);
  const [walletNote, setWalletNote] = useState('');
  const [saving, setSaving] = useState(false);
  const edited = useRef(false);

  // Two devices may each have saved one; the newest wins.
  const saved = useMemo(
    () => [...items].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0],
    [items]
  );
  // Fill the form from the saved figures, unless the user has started typing.
  useEffect(() => {
    if (saved && !edited.current) setForm(toForm(saved.data));
  }, [saved]);

  const change = (patch) => {
    edited.current = true;
    setForm((f) => ({ ...f, ...patch }));
  };

  const fillFromWallets = () => {
    const t = walletTotals(walletData?.wallets, walletData?.balances, settings.currency);
    const skipped = t.skipped.map((s) => `${s.name} (${s.reason})`).join(', ');
    const skippedText = skipped ? ` Not counted: ${skipped}. Add anything you owe under debts.` : '';
    if (!t.counted.length) {
      setWalletNote(`No wallet has money to count.${skippedText}`);
      return;
    }
    change({ cash: toInputText(t.cash), bank: toInputText(t.bank), mobile: toInputText(t.mobile) });
    setWalletNote(`Filled from ${t.counted.join(', ')}.${skippedText}`);
  };

  const save = async () => {
    setSaving(true);
    try {
      if (saved) await update(saved.id, { data: form });
      else await add({ title: 'Jakat', data: form });
      toast.show('Saved', { variant: 'success' });
    } catch (e) {
      logError('jakat.save', e);
      toast.show('Could not save', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const field = (key, label, isWeight = false) => {
    const text = form[key];
    const bad = text.trim() && (isWeight ? !(parseNumber(text) >= 0) : parseAmountInput(text) == null);
    return (
      <Input
        label={label} variant="surface" keyboardType="decimal-pad" value={text}
        onChangeText={(v) => change({ [key]: v })}
        error={bad ? (isWeight ? 'Enter a valid weight' : 'Enter a valid amount') : null}
      />
    );
  };

  const nothingEntered = Object.keys(DEFAULT_FORM)
    .filter((k) => !['weightUnit', 'priceUnit', 'basis'].includes(k))
    .every((k) => !form[k].trim());
  const weight = form.weightUnit;
  const price = form.priceUnit;

  return (
    <ToolScreen
      title="Jakat"
      footer={<Button title="Save figures" onPress={save} loading={saving} disabled={!ready || saving || (nothingEntered && !saved)} />}
    >
      {nothingEntered ? (
        <Group padded>
          <Text style={[TEXT_STYLES.body, { marginBottom: SPACING.md }]}>
            Enter what you own and today's gold or silver price to work out your jakat. You can start with the money already in your wallets.
          </Text>
          <Button title="Use my wallet total" variant="subtle" onPress={fillFromWallets} />
          {walletNote ? <Text style={[TEXT_STYLES.bodySmall, { marginTop: SPACING.sm }]}>{walletNote}</Text> : null}
        </Group>
      ) : null}

      <Group title="Gold and silver" padded>
        <ChipRow label="Weight you own is in" options={UNITS} value={weight} onChange={(v) => change({ weightUnit: v })} />
        <ChipRow label="Today's price is per" options={UNITS} value={price} onChange={(v) => change({ priceUnit: v })} />
        {field('gold', `Gold you own (${weight})`, true)}
        {field('goldPrice', `Gold price per ${price} today`)}
        {field('silver', `Silver you own (${weight})`, true)}
        {field('silverPrice', `Silver price per ${price} today`)}
        <ChipRow label="Measure nisab by" options={BASES} value={form.basis} onChange={(v) => change({ basis: v })} />
      </Group>

      <Group title="Money" padded>
        {nothingEntered ? null : (
          <>
            <Button title="Use my wallet total" variant="subtle" onPress={fillFromWallets} style={{ marginBottom: SPACING.lg }} />
            {walletNote ? <Text style={[TEXT_STYLES.bodySmall, { marginBottom: SPACING.lg }]}>{walletNote}</Text> : null}
          </>
        )}
        {field('cash', 'Cash')}
        {field('bank', 'Money in bank')}
        {field('mobile', 'Mobile wallets (bKash, Nagad, Rocket)')}
        {field('investments', 'Investments')}
        {field('receivable', 'Money owed to you')}
        {field('debts', 'Debts you owe')}
      </Group>

      <Working result={calculateJakat(form)} currency={settings.currency} />
      <Text style={TEXT_STYLES.bodySmall}>{NOTE}</Text>
    </ToolScreen>
  );
}
