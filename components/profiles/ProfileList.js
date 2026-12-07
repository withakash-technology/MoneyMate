import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT, SPACING, themedStyles } from '../../constants/theme';
import { useData } from '../../context/data/DataProvider';
import { useToast } from '../ui/Toast';
import { formatAmount } from '../../utils/currency';
import { hSuccess } from '../../utils/haptics';
import ProfileEditor from './ProfileEditor';

export const profileSummary = (p, currency) => {
  const mode = p.mode === 'expense_only' ? 'Expenses only' : 'Income and expenses';
  return p.monthly_budget > 0 ? `${mode} · Budget ${formatAmount(p.monthly_budget, currency)}` : mode;
};

// Every profile in one visible list: tap a row to switch, tap the pencil to
// edit (including the one in use). Shared by Settings and the Home sheet.
const ProfileList = ({ onSwitched }) => {
  const { profiles, activeProfileId, switchProfile, addProfile, updateProfile, deleteProfile, settings } = useData();
  const { show } = useToast();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const openEditor = (p) => { setEditing(p); setEditorOpen(true); };

  const pick = async (p) => {
    if (p.id !== activeProfileId) {
      await switchProfile(p.id);
      hSuccess();
      show(`Switched to ${p.name}`, { variant: 'success' });
    }
    onSwitched?.();
  };

  const save = async (data) => {
    if (editing) {
      await updateProfile(editing.id, data);
      return;
    }
    const created = await addProfile(data);
    if (created?.id) await switchProfile(created.id);
  };

  return (
    <View>
      {profiles.map((p) => {
        const active = p.id === activeProfileId;
        const summary = profileSummary(p, settings?.currency || 'BDT');
        return (
          <View key={p.id} style={styles.row}>
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${p.name}, ${summary}`}
              onPress={() => pick(p)}
              style={({ pressed }) => [styles.main, pressed && { backgroundColor: COLORS.surfacePressed }]}
            >
              <View style={[styles.icon, { backgroundColor: `${p.color}26` }]}>
                <Ionicons name={p.icon} size={20} color={p.color} />
              </View>
              <View style={styles.text}>
                <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                <Text style={styles.sub} numberOfLines={1}>{summary}</Text>
              </View>
              {active ? <Ionicons name="checkmark-circle" size={22} color={COLORS.primary} /> : null}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Edit ${p.name}`}
              onPress={() => openEditor(p)}
              style={styles.edit}
            >
              <Ionicons name="pencil-outline" size={18} color={COLORS.textSecondary} />
            </Pressable>
          </View>
        );
      })}

      <Pressable
        accessibilityRole="button"
        onPress={() => openEditor(null)}
        style={({ pressed }) => [styles.add, pressed && { backgroundColor: COLORS.surfacePressed }]}
      >
        <View style={[styles.icon, { backgroundColor: COLORS.tint }]}>
          <Ionicons name="add" size={22} color={COLORS.primary} />
        </View>
        <View style={styles.text}>
          <Text style={styles.name}>Add profile</Text>
          <Text style={styles.sub}>Keep office or family money separate</Text>
        </View>
      </Pressable>

      {editorOpen ? (
        <ProfileEditor
          visible
          onClose={() => setEditorOpen(false)}
          initial={editing}
          onSave={save}
          onDelete={deleteProfile}
        />
      ) : null}
    </View>
  );
};

const styles = themedStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: 1, borderBottomColor: COLORS.border },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 68, paddingLeft: SPACING.lg, paddingRight: SPACING.sm },
  icon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, marginHorizontal: SPACING.md },
  name: { color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15 },
  sub: { color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 12, marginTop: 2 },
  edit: { width: 52, alignItems: 'center', justifyContent: 'center' },
  add: { flexDirection: 'row', alignItems: 'center', minHeight: 68, paddingHorizontal: SPACING.lg },
}));

export default ProfileList;
