import { Alert } from '../../lib/alert';
import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT, RADIUS, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';
import { CATEGORY_ICONS, CATEGORY_COLORS } from '../../constants/icons';
import Sheet from '../ui/Sheet';
import SheetHeader from '../ui/SheetHeader';
import Input from '../ui/Input';
import Button from '../ui/Button';
import { useToast } from '../ui/Toast';
import { hError, hSuccess, hSelection } from '../../utils/haptics';

const PROFILE_ICONS = [
  'person-circle-outline',
  'briefcase-outline',
  'home-outline',
  'people-outline',
  'business-outline',
  'school-outline',
  'heart-outline',
  'wallet-outline',
  'card-outline',
  'cash-outline',
  'star-outline',
  'sparkles-outline',
];

const NAME_IDEAS = [
  { name: 'Personal', icon: 'person-circle-outline' },
  { name: 'Office', icon: 'briefcase-outline' },
  { name: 'Family', icon: 'people-outline' },
  { name: 'Business', icon: 'business-outline' },
];

const ProfileEditor = ({ visible, onClose, initial, onSave, onDelete }) => {
  const { show } = useToast();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('person-circle-outline');
  const [color, setColor] = useState('#F32716');
  const [budget, setBudget] = useState('');
  const [threshold, setThreshold] = useState('80');
  // 'salary' = full income + expense view (default).
  // 'expense_only' = simplified mode for users who just want to track
  // monthly spending without ever logging income.
  const [mode, setMode] = useState('salary');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setName(initial?.name || '');
      setIcon(initial?.icon || 'person-circle-outline');
      setColor(initial?.color || '#F32716');
      setBudget(initial?.monthly_budget ? String(initial.monthly_budget) : '');
      setThreshold(initial?.alert_threshold ? String(initial.alert_threshold) : '80');
      setMode(initial?.mode || 'salary');
    }
  }, [visible, initial]);

  const isEdit = !!initial?.id;

  const handleSave = async () => {
    if (!name.trim()) {
      hError();
      show('Give the profile a name', { variant: 'error' });
      return;
    }
    setSaving(true);
    try {
      await onSave?.({
        name: name.trim(),
        icon,
        color,
        monthly_budget: Number(budget) || 0,
        alert_threshold: Math.min(100, Math.max(50, Number(threshold) || 80)),
        mode,
      });
      hSuccess();
      onClose?.();
    } catch (e) {
      hError();
      show('Could not save', { variant: 'error', description: e?.message });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (initial?.is_default) {
      show('Default profile cannot be deleted', { variant: 'warning' });
      return;
    }
    Alert.alert(
      'Delete profile?',
      `This will permanently remove "${initial?.name}" and ALL its transactions, custom categories, and recurring entries. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const ok = await onDelete?.(initial.id);
            if (ok) {
              hSuccess();
              onClose?.();
            }
          },
        },
      ]
    );
  };

  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetHeader
        title={isEdit ? 'Edit profile' : 'New profile'}
        subtitle={isEdit ? initial?.name : 'A separate set of transactions and budget'}
        onClose={onClose}
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.lg }} keyboardShouldPersistTaps="handled">
        <Input
          label="Name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Office, Family"
          variant="surface"
          leftIcon="text-outline"
          autoCapitalize="words"
        />

        {!isEdit ? (
          <View style={[styles.chipRow, { marginBottom: SPACING.md }]}>
            {NAME_IDEAS.map((idea) => (
              <Pressable
                key={idea.name}
                accessibilityRole="button"
                onPress={() => { hSelection(); setName(idea.name); setIcon(idea.icon); }}
                style={[styles.chip, name === idea.name && styles.chipOn]}
              >
                <Text style={[styles.chipText, name === idea.name && { color: COLORS.textPrimary }]}>{idea.name}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Text style={[TEXT_STYLES.label, { marginTop: SPACING.sm, marginBottom: SPACING.md }]}>What do you want to track?</Text>
        <View style={{ gap: SPACING.sm }}>
          <ModeOption
            active={mode === 'salary'}
            color={color}
            icon="wallet-outline"
            title="Income and expenses"
            subtitle="See what comes in, what goes out and your balance"
            onPress={() => { hSelection(); setMode('salary'); }}
          />
          <ModeOption
            active={mode === 'expense_only'}
            color={color}
            icon="trending-down-outline"
            title="Expenses only"
            subtitle="Just log what you spend"
            onPress={() => { hSelection(); setMode('expense_only'); }}
          />
        </View>

        <View style={{ marginTop: SPACING.xl }}>
          <Input
            label="Monthly budget (optional)"
            value={budget}
            onChangeText={(v) => setBudget(v.replace(/[^0-9.]/g, ''))}
            keyboardType="decimal-pad"
            placeholder="0"
            variant="surface"
            leftIcon="cash-outline"
          />
          {Number(budget) > 0 ? (
            <>
              <Text style={[TEXT_STYLES.label, { marginBottom: SPACING.sm }]}>Warn me when I have used</Text>
              <View style={styles.chipRow}>
                {['50', '70', '80', '90', '100'].map((t) => (
                  <Pressable
                    key={t}
                    accessibilityRole="button"
                    accessibilityState={{ selected: threshold === t }}
                    onPress={() => { hSelection(); setThreshold(t); }}
                    style={[styles.chip, threshold === t && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, threshold === t && { color: COLORS.textPrimary }]}>{t}%</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
        </View>

        <Text style={[TEXT_STYLES.label, { marginTop: SPACING.md, marginBottom: SPACING.md }]}>Icon</Text>
        <View style={styles.iconGrid}>
          {PROFILE_ICONS.map((ic) => (
            <Pressable
              key={ic}
              onPress={() => { hSelection(); setIcon(ic); }}
              style={[
                styles.iconCell,
                { borderColor: ic === icon ? color : COLORS.border, backgroundColor: ic === icon ? `${color}25` : COLORS.surface },
              ]}
            >
              <Ionicons name={ic} size={20} color={ic === icon ? color : COLORS.textSecondary} />
            </Pressable>
          ))}
        </View>

        <Text style={[TEXT_STYLES.label, { marginTop: SPACING.lg, marginBottom: SPACING.md }]}>Color</Text>
        <View style={styles.colorRow}>
          {CATEGORY_COLORS.map((c) => (
            <Pressable
              key={c}
              accessibilityLabel={`Color ${c}`}
              accessibilityState={{ selected: c === color }}
              onPress={() => { hSelection(); setColor(c); }}
              style={[
                styles.colorDot,
                { backgroundColor: c, borderWidth: c === color ? 3 : 0, borderColor: COLORS.white },
              ]}
            />
          ))}
        </View>


      </ScrollView>
      <View style={styles.footer}>
        <Button
          title={isEdit ? 'Save changes' : 'Create profile'}
          onPress={handleSave}
          loading={saving}
          disabled={saving}
        />
        {isEdit && !initial?.is_default ? (
          <Pressable accessibilityRole="button" onPress={handleDelete} hitSlop={8} style={styles.deleteLink}>
            <Text style={styles.deleteText}>Delete profile</Text>
          </Pressable>
        ) : null}
      </View>
    </Sheet>
  );
};

// Two-card mode selector. Active card uses the profile colour as accent so
// the selection feels visually consistent with the rest of the editor.
const ModeOption = ({ active, color, icon, title, subtitle, onPress }) => (
  <Pressable
    onPress={onPress}
    style={[
      styles.modeCard,
      active && {
        borderColor: color,
        backgroundColor: `${color}18`,
      },
    ]}
  >
    <View
      style={[
        styles.modeIcon,
        { backgroundColor: active ? `${color}33` : COLORS.surface, borderColor: active ? `${color}55` : COLORS.border },
      ]}
    >
      <Ionicons name={icon} size={20} color={active ? color : COLORS.textSecondary} />
    </View>
    <View style={{ flex: 1, marginLeft: SPACING.md }}>
      <Text style={{ color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 14 }}>{title}</Text>
      <Text style={{ color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2, lineHeight: 16 }}>
        {subtitle}
      </Text>
    </View>
    <Ionicons
      name={active ? 'checkmark-circle' : 'ellipse-outline'}
      size={20}
      color={active ? color : COLORS.textMuted}
    />
  </Pressable>
);

const styles = themedStyles(() => ({
  footer: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  deleteLink: { alignSelf: 'center', paddingVertical: SPACING.md },
  deleteText: { color: COLORS.danger, fontFamily: FONT.medium, fontSize: 14 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chip: { minHeight: 40, paddingHorizontal: SPACING.lg, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface },
  chipOn: { borderColor: COLORS.tintBorder, backgroundColor: COLORS.tint },
  chipText: { color: COLORS.textSecondary, fontFamily: FONT.medium, fontSize: 13 },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  iconCell: {
    width: 48, height: 48, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5,
  },
  colorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  colorDot: {
    width: 36, height: 36, borderRadius: 18,
  },
  modeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
  },
  modeIcon: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1,
  },
}));

export default ProfileEditor;
