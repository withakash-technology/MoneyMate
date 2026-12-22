import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ToolScreen, Group, FormSheet, DateField } from '../../components/tools/ToolKit';
import LogRow from '../../components/tools/bike/LogRow';
import ToggleRow from '../../components/tools/namaz/ToggleRow';
import { ensureNotifications, NOTIFICATIONS_OFF } from '../../components/tools/namaz/notify';
import Button from '../../components/ui/Button';
import Chip from '../../components/ui/Chip';
import EmptyState from '../../components/ui/EmptyState';
import Input from '../../components/ui/Input';
import SegmentedControl from '../../components/ui/SegmentedControl';
import { useToast } from '../../components/ui/Toast';
import { useData } from '../../context/data/DataProvider';
import { useTool } from '../../lib/tools/useTool';
import {
  FUEL_KIND, SERVICE_KIND, SERVICE_TYPES, computeMileage, currentOdometer, latestServices, litresLabel,
  odometerProblem, serviceStatus, sortFills, sortServices,
} from '../../lib/tools/bike';
import { parseDay, toDay } from '../../lib/tools/countdown';
import { parseAmountInput, toDisplayNumber, toInputText } from '../../lib/money';
import { formatAmount } from '../../utils/currency';
import { fmt } from '../../utils/date';
import { COLORS, FONT, SPACING, themedStyles } from '../../constants/theme';

const TABS = [{ value: 'fuel', label: 'Fuel' }, { value: 'service', label: 'Service' }];

// Litres and odometer are typed like amounts: at most two decimals.
const decimal = (text) => {
  const v = parseAmountInput(text);
  return v == null ? null : v / 100;
};

export default function BikeScreen() {
  const router = useRouter();
  const { show } = useToast();
  const { settings } = useData();
  const fuel = useTool(FUEL_KIND);
  const service = useTool(SERVICE_KIND);
  const [tab, setTab] = useState('fuel');
  const [fill, setFill] = useState(null);
  const [fillOpen, setFillOpen] = useState(false);
  const [job, setJob] = useState(null);
  const [jobOpen, setJobOpen] = useState(false);

  const all = [...fuel.items, ...service.items];
  const now = new Date();
  const odometerNow = currentOdometer(all);
  const mileage = computeMileage(fuel.items);
  const fills = sortFills(fuel.items).reverse();
  const jobs = sortServices(service.items);
  const live = new Set(latestServices(service.items).map((s) => s.id));

  const money = (minor) => formatAmount(toDisplayNumber(minor), settings?.currency, { decimals: minor % 100 ? 2 : 0 });

  const addExpense = (minor, title, date) =>
    router.push({
      pathname: '/add-transaction',
      params: {
        type: 'expense',
        amount: toInputText(minor),
        title,
        ...(date && date !== toDay(new Date()) ? { date: parseDay(date).toISOString() } : null),
      },
    });

  const openFill = (item) => {
    const d = item?.data;
    setFill(d
      ? {
        id: item.id, date: parseDay(d.date), litres: toInputText(d.litres_centi), amount: toInputText(d.amount_minor),
        odometer: String(d.odometer_km), full: !!d.full, missed: !!d.missed,
      }
      : { id: null, date: new Date(), litres: '', amount: '', odometer: '', full: fills[0] ? !!fills[0].data.full : true, missed: false });
    setFillOpen(true);
  };

  const openJob = (item) => {
    const d = item?.data;
    setJob(d
      ? {
        id: item.id, type: item.title, date: parseDay(d.date), odometer: d.odometer_km ? String(d.odometer_km) : '',
        cost: d.cost_minor ? toInputText(d.cost_minor) : '', nextDate: parseDay(d.next_date), nextKm: d.next_km ? String(d.next_km) : '',
      }
      : { id: null, type: '', date: new Date(), odometer: '', cost: '', nextDate: null, nextKm: '' });
    setJobOpen(true);
  };

  const checkDate = (date) => {
    if (!date) throw new Error('Pick a date');
    if (toDay(date) > toDay(new Date())) throw new Error('The date cannot be in the future');
    return toDay(date);
  };

  const saveFill = async () => {
    const date = checkDate(fill.date);
    const litres = parseAmountInput(fill.litres);
    const amount = parseAmountInput(fill.amount);
    const reading = decimal(fill.odometer);
    if (!litres) throw new Error('Enter the litres');
    if (amount == null) throw new Error('Enter a valid amount');
    if (!reading) throw new Error('Enter the odometer reading');
    const problem = odometerProblem(all, { id: fill.id, date, odometer_km: reading });
    if (problem) throw new Error(problem);
    const fields = {
      title: 'Fuel fill',
      data: { date, litres_centi: litres, amount_minor: amount, odometer_km: reading, full: fill.full, missed: fill.missed },
    };
    if (fill.id) await fuel.update(fill.id, fields);
    else await fuel.add(fields);
  };

  const saveJob = async () => {
    const title = job.type.trim();
    if (!title) throw new Error('Choose or type the service');
    const date = checkDate(job.date);
    const reading = job.odometer.trim() ? decimal(job.odometer) : 0;
    const cost = job.cost.trim() ? parseAmountInput(job.cost) : 0;
    const nextKm = job.nextKm.trim() ? decimal(job.nextKm) : null;
    if (reading == null) throw new Error('Enter a valid odometer reading');
    if (cost == null) throw new Error('Enter a valid cost');
    if (job.nextKm.trim() && !nextKm) throw new Error('Enter a valid next due km');
    if (nextKm && reading && nextKm <= reading) throw new Error('Next due km must be more than the odometer');
    const nextDate = job.nextDate ? toDay(job.nextDate) : null;
    if (nextDate && nextDate <= date) throw new Error('Next due date must be after the service date');
    if (reading) {
      const problem = odometerProblem(all, { id: job.id, date, odometer_km: reading });
      if (problem) throw new Error(problem);
    }
    const fields = {
      title,
      data: { date, odometer_km: reading, cost_minor: cost, next_date: nextDate, next_km: nextKm },
      due_date: nextDate ? parseDay(nextDate).toISOString() : null,
    };
    if (job.id) await service.update(job.id, fields);
    else await service.add(fields);
    if (nextDate && !(await ensureNotifications())) show(NOTIFICATIONS_OFF, { variant: 'warning' });
  };

  const dueText = (item) => {
    if (!live.has(item.id)) return null;
    const { daysLeft, kmLeft, due } = serviceStatus(item, odometerNow, now);
    if (due) return 'Due';
    if (daysLeft !== null) return daysLeft === 1 ? 'In 1 day' : `In ${daysLeft} days`;
    return kmLeft !== null ? `${kmLeft} km left` : null;
  };

  const jobSubtitle = (item) => {
    const d = item.data;
    const next = [d.next_date ? fmt(parseDay(d.next_date)) : null, d.next_km ? `${d.next_km} km` : null].filter(Boolean).join(' or ');
    const done = [fmt(parseDay(d.date)), d.odometer_km ? `${d.odometer_km} km` : null, d.cost_minor ? money(d.cost_minor) : null]
      .filter(Boolean).join(', ');
    return next ? `${done}. Next: ${next}` : done;
  };

  const rows = tab === 'fuel' ? fills : jobs;
  const addLabel = tab === 'fuel' ? 'Add fuel fill' : 'Add service';
  const openAdd = () => (tab === 'fuel' ? openFill(null) : openJob(null));

  return (
    <ToolScreen title="Bike log" footer={rows.length ? <Button title={addLabel} onPress={openAdd} /> : null}>
      <View style={{ marginBottom: SPACING.lg }}>
        <SegmentedControl options={TABS} value={tab} onChange={setTab} />
      </View>

      {tab === 'fuel' && fills.length ? (
        <Group padded>
          <View style={styles.stats}>
            <Stat label="Average km per litre" value={mileage.average ? mileage.average.toFixed(1) : '-'} />
            <Stat label="Last km per litre" value={mileage.last ? mileage.last.toFixed(1) : '-'} />
            <Stat label="Fuel cost per km" value={mileage.costPerKmMinor != null ? money(mileage.costPerKmMinor) : '-'} />
          </View>
          {!mileage.average ? (
            <Text style={styles.hint}>Mileage appears after two full-tank fills. Partial fills in between are counted.</Text>
          ) : null}
        </Group>
      ) : null}

      {!rows.length ? (
        <EmptyState
          icon={tab === 'fuel' ? 'speedometer-outline' : 'construct-outline'}
          title={tab === 'fuel' ? 'No fuel fills yet' : 'No service records yet'}
          subtitle={tab === 'fuel'
            ? 'Record each fill to see your km per litre.'
            : 'Keep engine oil and repair records, with a reminder for the next one.'}
          action={<Button title={addLabel} fullWidth={false} onPress={openAdd} />}
        />
      ) : null}

      {tab === 'fuel' && fills.length ? (
        <Group title="Fills">
          {fills.map((f) => {
            const d = f.data;
            const kmpl = mileage.byId[f.id];
            const title = fmt(parseDay(d.date));
            return (
              <LogRow
                key={f.id}
                title={title}
                subtitle={`${litresLabel(d.litres_centi)}, ${money(d.amount_minor)}, ${d.odometer_km} km`}
                value={kmpl ? `${kmpl.toFixed(1)} km/L` : d.full ? null : 'Partial'}
                onPress={() => openFill(f)}
                onExpense={d.amount_minor > 0 ? () => addExpense(d.amount_minor, `Fuel ${litresLabel(d.litres_centi)}`, d.date) : null}
              />
            );
          })}
        </Group>
      ) : null}

      {tab === 'service' && jobs.length ? (
        <Group title="Services">
          {jobs.map((j) => {
            const value = dueText(j);
            return (
              <LogRow
                key={j.id}
                title={j.title}
                subtitle={jobSubtitle(j)}
                value={value}
                valueColor={value === 'Due' ? COLORS.danger : undefined}
                onPress={() => openJob(j)}
                onExpense={j.data.cost_minor > 0 ? () => addExpense(j.data.cost_minor, `Bike ${j.title.toLowerCase()}`, j.data.date) : null}
              />
            );
          })}
        </Group>
      ) : null}

      <FormSheet
        visible={fillOpen}
        title={fill?.id ? 'Edit fill' : 'New fuel fill'}
        onClose={() => setFillOpen(false)}
        onSubmit={saveFill}
        onDelete={fill?.id ? () => fuel.remove(fill.id) : undefined}
      >
        {fill ? (
          <>
            <DateField label="Date" value={fill.date} onChange={(date) => setFill((f) => ({ ...f, date }))} />
            <Input variant="surface" label="Litres" value={fill.litres} onChangeText={(litres) => setFill((f) => ({ ...f, litres }))} keyboardType="decimal-pad" />
            <Input variant="surface" label="Amount paid" value={fill.amount} onChangeText={(amount) => setFill((f) => ({ ...f, amount }))} keyboardType="decimal-pad" />
            <Input
              variant="surface" label="Odometer (km)" value={fill.odometer} keyboardType="decimal-pad"
              hint={odometerNow ? `Last known: ${odometerNow} km` : undefined}
              onChangeText={(odometer) => setFill((f) => ({ ...f, odometer }))}
            />
            <ToggleRow plain title="Filled to a full tank" subtitle="Needed to work out mileage" value={fill.full} onChange={(full) => setFill((f) => ({ ...f, full }))} />
            <ToggleRow plain title="I missed a fill before this" subtitle="Skips mileage for this stretch" value={fill.missed} onChange={(missed) => setFill((f) => ({ ...f, missed }))} />
          </>
        ) : null}
      </FormSheet>

      <FormSheet
        visible={jobOpen}
        title={job?.id ? 'Edit service' : 'New service'}
        onClose={() => setJobOpen(false)}
        onSubmit={saveJob}
        onDelete={job?.id ? () => service.remove(job.id) : undefined}
      >
        {job ? (
          <>
            <View style={styles.chips}>
              {SERVICE_TYPES.map((t) => (
                <Chip key={t} label={t} selected={job.type === t} onPress={() => setJob((j) => ({ ...j, type: t }))} />
              ))}
            </View>
            <Input variant="surface" label="Service" value={job.type} onChangeText={(type) => setJob((j) => ({ ...j, type }))} autoCapitalize="sentences" maxLength={60} />
            <DateField label="Date" value={job.date} onChange={(date) => setJob((j) => ({ ...j, date }))} />
            <Input variant="surface" label="Odometer (km)" value={job.odometer} onChangeText={(odometer) => setJob((j) => ({ ...j, odometer }))} keyboardType="decimal-pad" />
            <Input variant="surface" label="Cost" value={job.cost} onChangeText={(cost) => setJob((j) => ({ ...j, cost }))} keyboardType="decimal-pad" />
            <DateField label="Next due date" value={job.nextDate} onChange={(nextDate) => setJob((j) => ({ ...j, nextDate }))} clearable />
            <Input variant="surface" label="Next due at (km)" value={job.nextKm} onChangeText={(nextKm) => setJob((j) => ({ ...j, nextKm }))} keyboardType="decimal-pad" />
          </>
        ) : null}
      </FormSheet>
    </ToolScreen>
  );
}

const Stat = ({ label, value }) => (
  <View style={{ flex: 1 }} accessible>
    <Text style={styles.statValue}>{value}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </View>
);

const styles = themedStyles(() => ({
  stats: { flexDirection: 'row', gap: SPACING.md },
  statValue: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 20 },
  statLabel: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
  hint: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13, marginTop: SPACING.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, marginBottom: SPACING.lg },
}));
