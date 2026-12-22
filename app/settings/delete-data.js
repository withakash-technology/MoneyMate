import React, { useState } from 'react';
import { ScrollView, View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { COLORS, FONT, RADIUS, SPACING } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import PageHeader from '../../components/ui/PageHeader';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { deleteAllPhotos } from '../../components/tools/warranty/photoStore';
import { supabase } from '../../lib/supabase';
import { clearLocalDataTables, KEYS, remove } from '../../lib/storage';
import { hSuccess, hError } from '../../utils/haptics';

export default function DeleteDataPage() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const { show } = useToast();
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);

  const confirmsMatch =
    !!user?.email && confirm.trim().toLowerCase() === user.email.trim().toLowerCase();

  const performDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    let accountDeleted = false;
    let accountDeleteError = null;
    try {
      // Delete cloud rows first (so RLS doesn't block them once we sign out).
      // profiles must be removed too — earlier this was missed and orphaned rows
      // came back on re-login from another device.
      if (user?.id) {
        await Promise.all([
          supabase.from('transactions').delete().eq('user_id', user.id),
          supabase.from('tool_items').delete().eq('user_id', user.id),
          supabase.from('categories').delete().eq('user_id', user.id),
          supabase.from('recurring_transactions').delete().eq('user_id', user.id),
          supabase.from('user_settings').delete().eq('user_id', user.id),
          supabase.from('profiles').delete().eq('user_id', user.id),
        ]);

        // Delete the auth user via SECURITY DEFINER RPC. The anon key can't
        // touch auth.users directly, so this requires the `delete_user` SQL
        // function to be installed in Supabase (see supabase/delete_user.sql).
        const { error } = await supabase.rpc('delete_user');
        if (error) {
          accountDeleteError = error;
        } else {
          accountDeleted = true;
        }
      }
      // Wipe local data + last-user marker so next login is clean.
      await clearLocalDataTables();
      await deleteAllPhotos();
      await remove(KEYS.LAST_USER_ID);
      hSuccess();
      if (accountDeleted) {
        show('Your account and all data have been deleted', { variant: 'success' });
      } else if (accountDeleteError) {
        show('Data deleted, but account could not be removed', {
          variant: 'warning',
          description: accountDeleteError.message || 'Run the delete_user SQL on Supabase.',
        });
      } else {
        show('All local data cleared', { variant: 'success' });
      }
      // Sign out and bounce to welcome.
      await signOut();
      router.replace('/(auth)/welcome');
    } catch (e) {
      hError();
      show('Could not delete data. Try again.', { variant: 'error', description: e?.message });
    } finally {
      setDeleting(false);
      setConfirm('');
    }
  };

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }}>
        <PageHeader title="Delete my data" />
        <ScrollView contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge }} keyboardShouldPersistTaps="handled">
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              backgroundColor: COLORS.expenseBg,
              borderWidth: 1,
              borderColor: COLORS.expenseBorder,
              borderRadius: RADIUS.lg,
              padding: SPACING.lg,
              marginBottom: SPACING.xl,
            }}
          >
            <Ionicons name="warning" size={20} color={COLORS.danger} style={{ marginRight: SPACING.sm, marginTop: 2 }} />
            <Text style={{ color: COLORS.textPrimary, fontFamily: FONT.regular, fontSize: 14, lineHeight: 20, flex: 1 }}>
              This will <Text style={{ fontFamily: FONT.semibold, color: COLORS.danger }}>permanently delete</Text> every transaction, category, recurring item, tool record, and setting from both the cloud and this device. The action cannot be undone.
            </Text>
          </View>

          <Text style={{ color: COLORS.textSecondary, fontFamily: FONT.regular, fontSize: 13, marginBottom: SPACING.sm }}>
            To confirm, type your email below:
          </Text>
          <Text style={{ color: COLORS.textPrimary, fontFamily: FONT.semibold, fontSize: 15, marginBottom: SPACING.md }}>
            {user?.email}
          </Text>

          <Input
            value={confirm}
            onChangeText={setConfirm}
            placeholder={user?.email}
            variant="surface"
            autoCapitalize="none"
            keyboardType="email-address"
            leftIcon="mail-outline"
            editable={!deleting}
          />

          <Button
            title={deleting ? 'Deleting…' : 'Delete forever'}
            variant="danger"
            onPress={performDelete}
            loading={deleting}
            disabled={!confirmsMatch || deleting}
            style={{ marginTop: SPACING.md }}
          />
          <Button
            title="Cancel"
            variant="ghost"
            onPress={() => !deleting && router.back()}
            style={{ marginTop: SPACING.sm }}
            disabled={deleting}
          />
        </ScrollView>
      </SafeAreaView>
    </GradientBackground>
  );
}
