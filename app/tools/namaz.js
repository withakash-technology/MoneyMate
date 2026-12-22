import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ToolScreen, Group, ItemRow } from '../../components/tools/ToolKit';
import DistrictSheet from '../../components/tools/namaz/DistrictSheet';
import Stepper from '../../components/tools/namaz/Stepper';
import ToggleRow from '../../components/tools/namaz/ToggleRow';
import { ensureNotifications, NOTIFICATIONS_OFF } from '../../components/tools/namaz/notify';
import Toggle from '../../components/ui/Toggle';
import { useToast } from '../../components/ui/Toast';
import { useTool } from '../../lib/tools/useTool';
import {
  PRAYERS, SETTINGS_KIND, formatRemaining, getDayTimes, getNextPrayer, normalizeSettings, pickSettingsItem, shiftDay,
} from '../../lib/tools/namaz';
import { logError } from '../../lib/log';
import { fmt, fmtTime } from '../../utils/date';
import { COLORS, FONT, SPACING, themedStyles } from '../../constants/theme';

const ROWS = [PRAYERS[0], { key: 'sunrise', name: 'Sunrise' }, ...PRAYERS.slice(1)];
const signed = (n) => (n > 0 ? `+${n} min` : `${n} min`);

export default function NamazScreen() {
  const { items, add, update } = useTool(SETTINGS_KIND);
  const { show } = useToast();
  const [now, setNow] = useState(() => new Date());
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);

  const saved = pickSettingsItem(items);
  const stored = useMemo(() => normalizeSettings(saved?.data), [saved]);
  const s = draft || stored;

  // Writes are queued so quick taps can never create two settings records.
  const latest = useRef(s);
  latest.current = s;
  const idRef = useRef(null);
  idRef.current = saved?.id || idRef.current;
  const queue = useRef(Promise.resolve());

  const change = (patch) => {
    const next = normalizeSettings({ ...latest.current, ...patch });
    latest.current = next;
    setDraft(next);
    queue.current = queue.current
      .then(async () => {
        if (idRef.current) await update(idRef.current, { data: next });
        else idRef.current = (await add({ title: 'Namaz settings', data: next })).id;
      })
      .catch((e) => {
        logError('namaz.save', e);
        show('Could not save', { variant: 'error' });
      });
  };

  const setReminder = async (patch, on) => {
    change(patch);
    if (on && !(await ensureNotifications())) show(NOTIFICATIONS_OFF, { variant: 'warning' });
  };

  const toggleReminder = (key, on) => setReminder({ remind: { ...latest.current.remind, [key]: on } }, on);

  const today = getDayTimes(now, s);
  const tomorrow = getDayTimes(shiftDay(now, 1), s);
  const next = getNextPrayer(now, s);
  const until = (date) => (date > now ? `In ${formatRemaining(date - now)}` : null);

  return (
    <ToolScreen title="Namaz and Sehri">
      <Pressable accessibilityRole="button" accessibilityLabel={`District: ${s.district}. Change`} onPress={() => setPicking(true)} style={styles.district}>
        <Ionicons name="location-outline" size={18} color={COLORS.textSecondary} />
        <Text style={styles.districtText}>{s.district}</Text>
        <Text style={styles.change}>Change district</Text>
      </Pressable>

      {next ? (
        <View style={styles.hero} accessible>
          <Text style={styles.heroCaption}>Next prayer</Text>
          <Text style={styles.heroName}>{next.name} at {fmtTime(next.time)}</Text>
          <Text style={styles.heroLeft}>{formatRemaining(next.time - now)} left</Text>
        </View>
      ) : null}

      <Group title="Fasting">
        <ItemRow title="Sehri ends today" subtitle={until(today.sehriEnd)} value={fmtTime(today.sehriEnd)} />
        <ItemRow title="Iftar today" subtitle={until(today.iftar)} value={fmtTime(today.iftar)} />
        <ItemRow title="Sehri ends tomorrow" subtitle={fmt(shiftDay(now, 1), 'EEEE, d MMM')} value={fmtTime(tomorrow.sehriEnd)} />
      </Group>

      <Group title={`Today, ${fmt(now, 'd MMM')}`}>
        {ROWS.map(({ key, name }) => {
          const isNext = next && today[key].getTime() === next.time.getTime();
          return (
            <ItemRow
              key={key}
              title={name}
              subtitle={isNext ? 'Next' : null}
              value={fmtTime(today[key])}
              valueColor={isNext ? COLORS.primary : undefined}
            />
          );
        })}
      </Group>

      <Text style={styles.note}>
        Calculated on your phone for the district town (Karachi method, Hanafi Asr). Your local mosque or the
        Islamic Foundation timetable may differ by a few minutes. Follow them when in doubt. To be safe for
        fasting, Sehri ends a little before Fajr and Iftar comes a little after sunset. You can change both below.
      </Text>

      <Group title="Adjust time and remind me">
        {PRAYERS.map(({ key, name }) => (
          <View key={key} style={styles.prayerRow}>
            <Text style={styles.prayerName}>{name}</Text>
            <Stepper
              label={`${name} time`}
              value={s.adjust[key]}
              text={signed(s.adjust[key])}
              min={-30}
              max={30}
              onChange={(v) => change({ adjust: { ...latest.current.adjust, [key]: v } })}
            />
            <Pressable
              accessibilityRole="switch"
              accessibilityLabel={`${name} reminder`}
              accessibilityState={{ checked: s.remind[key] }}
              onPress={() => toggleReminder(key, !s.remind[key])}
              style={styles.switch}
            >
              <Toggle value={s.remind[key]} onChange={(on) => toggleReminder(key, on)} />
            </Pressable>
          </View>
        ))}
      </Group>

      <Group title="Sehri and Iftar">
        <View style={styles.prayerRow}>
          <Text style={styles.prayerName}>Stop Sehri before Fajr</Text>
          <Stepper label="Sehri margin" value={s.sehriMargin} text={`${s.sehriMargin} min`} min={0} max={30} onChange={(v) => change({ sehriMargin: v })} />
        </View>
        <ToggleRow title="Sehri reminder" value={s.sehriRemind} onChange={(on) => setReminder({ sehriRemind: on }, on)} />
        {s.sehriRemind ? (
          <View style={styles.prayerRow}>
            <Text style={styles.prayerName}>Remind before Sehri ends</Text>
            <Stepper label="Sehri reminder time" value={s.sehriRemindBefore} text={`${s.sehriRemindBefore} min`} step={5} min={5} max={120} onChange={(v) => change({ sehriRemindBefore: v })} />
          </View>
        ) : null}
        <ToggleRow
          title="Iftar reminder"
          subtitle={`Iftar is Maghrib time, ${Math.abs(s.adjust.maghrib)} min ${s.adjust.maghrib < 0 ? 'before' : 'after'} sunset.`}
          value={s.iftarRemind}
          onChange={(on) => setReminder({ iftarRemind: on }, on)}
        />
      </Group>

      <DistrictSheet visible={picking} selected={s.district} onClose={() => setPicking(false)} onPick={(district) => change({ district })} />
    </ToolScreen>
  );
}

const styles = themedStyles(() => ({
  district: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginBottom: SPACING.sm },
  districtText: { flex: 1, marginLeft: SPACING.sm, color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 16 },
  change: { color: COLORS.primary, fontFamily: FONT.medium, fontSize: 14 },
  hero: { backgroundColor: COLORS.surface, borderRadius: 24, borderWidth: 1, borderColor: COLORS.tintBorder, padding: SPACING.xl, marginBottom: SPACING.lg },
  heroCaption: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13 },
  heroName: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 24, marginTop: SPACING.xs },
  heroLeft: { color: COLORS.primary, fontFamily: FONT.semibold, fontSize: 16, marginTop: SPACING.xs },
  note: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13, lineHeight: 18, marginBottom: SPACING.lg },
  prayerRow: {
    flexDirection: 'row', alignItems: 'center', minHeight: 62, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  prayerName: { flex: 1, paddingRight: SPACING.sm, color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 },
  switch: { minWidth: 58, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
}));
