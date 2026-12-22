import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';
import GradientBackground from '../GradientBackground';
import PageHeader from '../ui/PageHeader';
import Sheet from '../ui/Sheet';
import SheetHeader from '../ui/SheetHeader';
import Button from '../ui/Button';
import CategoryIcon from '../ui/CategoryIcon';
import DateTimePicker from '../ui/DateTimePicker';
import { Alert } from '../../lib/alert';
import { logError } from '../../lib/log';
import { fmt, fmtTime, safeParse } from '../../utils/date';

// Shared building blocks for the tool screens, so all of them look alike.

// A full page: back header, scrolling body, optional pinned button.
export const ToolScreen = ({ title, right = null, footer = null, children }) => (
  <GradientBackground>
    <SafeAreaView style={{ flex: 1 }}>
      <PageHeader title={title} right={right} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </SafeAreaView>
  </GradientBackground>
);

// A titled card that holds rows or any content. `padded` for non-row content.
export const Group = ({ title, padded = false, children }) => (
  <View style={{ marginBottom: SPACING.lg }}>
    {title ? <Text style={[TEXT_STYLES.label, { marginBottom: SPACING.sm }]}>{title}</Text> : null}
    <View style={[styles.group, padded && { padding: SPACING.lg }]}>{children}</View>
  </View>
);

export const ItemRow = ({ icon, color, title, subtitle, value, valueColor, onPress, left = null, right = null, done = false }) => (
  <Pressable
    accessibilityRole={onPress ? 'button' : undefined}
    accessibilityLabel={[title, subtitle, value].filter(Boolean).join(', ')}
    onPress={onPress}
    disabled={!onPress}
    style={({ pressed }) => [styles.row, pressed && { backgroundColor: COLORS.surfacePressed }]}
  >
    {left}
    {icon ? <CategoryIcon name={icon} color={color || COLORS.primary} size={38} /> : null}
    <View style={{ flex: 1, marginLeft: icon || left ? SPACING.md : 0 }}>
      <Text style={[styles.title, done && styles.done]} numberOfLines={2}>{title}</Text>
      {subtitle ? <Text style={styles.sub} numberOfLines={2}>{subtitle}</Text> : null}
    </View>
    {value ? <Text style={[styles.value, valueColor && { color: valueColor }]} numberOfLines={1}>{value}</Text> : null}
    {right}
  </Pressable>
);

// Add / edit form in a bottom sheet. onSubmit may throw: the message is shown
// and the sheet stays open. onDelete (edit only) is confirmed first.
export const FormSheet = ({ visible, title, onClose, onSubmit, onDelete, deleteMessage, submitLabel = 'Save', children }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => { setError(''); onClose?.(); };

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await onSubmit();
      close();
    } catch (e) {
      logError('FormSheet.submit', e);
      setError(e?.message || 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = () => {
    Alert.alert('Delete this?', deleteMessage ? `${deleteMessage} This cannot be undone.` : 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await onDelete();
            close();
          } catch (e) {
            logError('FormSheet.delete', e);
            setError('Could not delete');
          }
        },
      },
    ]);
  };

  return (
    <Sheet visible={visible} onClose={close}>
      <SheetHeader title={title} onClose={close} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.lg }}>
        {children}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button title={submitLabel} onPress={submit} loading={busy} disabled={busy} />
        {onDelete ? (
          <Pressable accessibilityRole="button" onPress={confirmDelete} hitSlop={8} style={styles.deleteLink}>
            <Text style={styles.deleteText}>Delete</Text>
          </Pressable>
        ) : null}
      </View>
    </Sheet>
  );
};

// Date or time input. value: Date | ISO string | null. onChange(Date | null).
export const DateField = ({ label, value, onChange, mode = 'date', clearable = false, placeholder = 'Pick' }) => {
  const [open, setOpen] = useState(false);
  const date = value ? safeParse(value) : null;
  return (
    <View style={{ marginBottom: SPACING.lg }}>
      {label ? <Text style={[TEXT_STYLES.label, { marginBottom: SPACING.sm }]}>{label}</Text> : null}
      <View style={styles.field}>
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)} style={styles.fieldMain}>
          <Ionicons name={mode === 'time' ? 'time-outline' : 'calendar-outline'} size={20} color={COLORS.textMuted} />
          <Text style={[styles.fieldText, !date && { color: COLORS.textMuted }]}>
            {date ? (mode === 'time' ? fmtTime(date) : fmt(date)) : placeholder}
          </Text>
        </Pressable>
        {clearable && date ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${label || 'value'}`} onPress={() => onChange(null)} style={styles.clear}>
            <Ionicons name="close-circle" size={20} color={COLORS.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {open ? (
        <DateTimePicker
          value={date || new Date()}
          mode={mode}
          onChange={(event, d) => { setOpen(false); if (event?.type === 'set' && d) onChange(d); }}
        />
      ) : null}
    </View>
  );
};

const styles = themedStyles(() => ({
  body: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.sm, paddingBottom: SPACING.huge },
  footer: {
    paddingHorizontal: SPACING.xl, paddingTop: SPACING.md, paddingBottom: SPACING.md,
    borderTopWidth: 1, borderTopColor: COLORS.border,
  },
  group: { backgroundColor: COLORS.surface, borderRadius: 24, borderWidth: 1, borderColor: COLORS.border, overflow: 'hidden' },
  row: {
    flexDirection: 'row', alignItems: 'center', minHeight: 62,
    paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  title: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 15 },
  done: { color: COLORS.textMuted, textDecorationLine: 'line-through' },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
  value: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 14, marginLeft: SPACING.sm, maxWidth: 140 },
  error: { color: COLORS.danger, fontFamily: FONT.medium, fontSize: 13, marginTop: SPACING.sm },
  deleteLink: { alignSelf: 'center', paddingTop: SPACING.md },
  deleteText: { color: COLORS.danger, fontFamily: FONT.medium, fontSize: 14 },
  field: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface },
  fieldMain: { flex: 1, flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', paddingHorizontal: SPACING.md },
  fieldText: { color: COLORS.textPrimary, fontFamily: FONT.regular, fontSize: 16, marginLeft: SPACING.md },
  clear: { width: 52, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
}));
