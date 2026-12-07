import React, { useState } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SPACING } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import PageHeader from '../../components/ui/PageHeader';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';
import { useData } from '../../context/data/DataProvider';
import { useRouter } from 'expo-router';
import { useToast } from '../../components/ui/Toast';
import { hSuccess } from '../../utils/haptics';

export default function BudgetPage() {
  const router = useRouter();
  const { settings, updateBudget } = useData();
  const { show } = useToast();
  const [budgetInput, setBudgetInput] = useState(String(settings.monthly_budget || ''));
  const [thresholdInput, setThresholdInput] = useState(String(settings.alert_threshold || 80));

  const saveBudget = async () => {
    const limit = Number(budgetInput) || 0;
    const thr = Math.min(100, Math.max(50, Number(thresholdInput) || 80));
    await updateBudget(limit, thr);
    hSuccess();
    show('Budget updated', { variant: 'success' });
    router.back();
  };

  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }}>
        <PageHeader title="Monthly budget" />
        <ScrollView contentContainerStyle={{ paddingHorizontal: SPACING.xl, paddingBottom: SPACING.huge }} keyboardShouldPersistTaps="handled">
          <Input
            label="Budget amount"
            value={budgetInput}
            onChangeText={(v) => setBudgetInput(v.replace(/[^0-9.]/g, ''))}
            keyboardType="decimal-pad"
            placeholder="0"
            variant="surface"
            leftIcon="cash-outline"
          />
          <Input
            label="Alert me at (%)"
            value={thresholdInput}
            onChangeText={(v) => setThresholdInput(v.replace(/[^0-9]/g, ''))}
            keyboardType="number-pad"
            placeholder="80"
            variant="surface"
            leftIcon="warning-outline"
            hint="Get notified when this percent of budget is used (50–100)"
          />
          <Button title="Save" onPress={saveBudget} style={{ marginTop: SPACING.md }} />
        </ScrollView>
      </SafeAreaView>
    </GradientBackground>
  );
}
