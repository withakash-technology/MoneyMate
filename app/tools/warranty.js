import React, { useMemo, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ToolScreen, Group, ItemRow } from '../../components/tools/ToolKit';
import EmptyState from '../../components/ui/EmptyState';
import Button from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import WarrantyForm from '../../components/tools/warranty/WarrantyForm';
import PhotoViewer from '../../components/tools/warranty/PhotoViewer';
import { photoExists, photoUri } from '../../components/tools/warranty/photoStore';
import { useTool } from '../../lib/tools/useTool';
import { warrantyRows } from '../../lib/tools/warranty';
import { daysLabel, expiryStatus, parseDay } from '../../lib/tools/documents';
import { useData } from '../../context/data/DataProvider';
import { toDisplayNumber } from '../../lib/money';
import { formatAmount } from '../../utils/currency';
import { COLORS, SPACING, TEXT_STYLES } from '../../constants/theme';
import { fmt } from '../../utils/date';

export default function WarrantyScreen() {
  const { items, add, update, remove } = useTool('warranty');
  const { settings } = useData();
  const { show } = useToast();
  const [form, setForm] = useState({ open: false, item: null });
  const [viewing, setViewing] = useState(null);
  const today = new Date().toDateString();
  const rows = useMemo(() => warrantyRows(items), [items, today]);

  const openAdd = () => setForm({ open: true, item: null });

  const viewReceipt = async (name) => {
    if (await photoExists(name)) setViewing(photoUri(name));
    else show('Photo is not on this phone', { description: 'Receipt photos do not sync.', variant: 'info' });
  };

  const money = (minor) => formatAmount(toDisplayNumber(minor), settings?.currency, { decimals: minor % 100 ? 2 : 0 });

  const row = ({ item, expiry, days, ended }) => {
    const d = item.data || {};
    const until = expiry ? `${ended ? 'Ended' : 'Until'} ${fmt(parseDay(expiry))}` : '';
    const soon = expiryStatus(days) === 'soon';
    return (
      <ItemRow
        key={item.id}
        title={item.title}
        subtitle={[until, [d.shop, d.price_minor != null ? money(d.price_minor) : ''].filter(Boolean).join(', ')].filter(Boolean).join('\n')}
        value={ended ? 'Ended' : daysLabel(days)}
        valueColor={ended ? COLORS.textMuted : soon ? COLORS.warning : undefined}
        onPress={() => setForm({ open: true, item })}
        right={d.photo ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View receipt for ${item.title}`}
            onPress={() => viewReceipt(d.photo)}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: SPACING.xs }}
          >
            <Ionicons name="receipt-outline" size={20} color={COLORS.textSecondary} />
          </Pressable>
        ) : null}
      />
    );
  };

  const running = rows.filter((r) => !r.ended);
  const ended = rows.filter((r) => r.ended);

  return (
    <ToolScreen title="Warranty box" footer={items.length ? <Button title="Add warranty" onPress={openAdd} /> : null}>
      {!items.length ? (
        <EmptyState
          icon="shield-checkmark-outline"
          title="No warranties yet"
          subtitle="Keep the purchase date and receipt of things you buy. Receipt photos do not sync."
          action={<Button title="Add warranty" onPress={openAdd} fullWidth={false} />}
        />
      ) : (
        <>
          {running.length ? <Group title="Under warranty">{running.map(row)}</Group> : null}
          {ended.length ? <Group title="Warranty ended">{ended.map(row)}</Group> : null}
          <Text style={TEXT_STYLES.caption}>Receipt photos do not sync with your MoneyMate account. Your phone&apos;s own backup may include them.</Text>
        </>
      )}
      <WarrantyForm
        visible={form.open}
        item={form.item}
        onClose={() => setForm((f) => ({ ...f, open: false }))}
        add={add}
        update={update}
        remove={remove}
      />
      <PhotoViewer uri={viewing} onClose={() => setViewing(null)} />
    </ToolScreen>
  );
}
