import React from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONT, SPACING, TEXT_STYLES, themedStyles } from '../../constants/theme';
import GradientBackground from '../../components/GradientBackground';
import { TOOL_GROUPS } from '../../constants/tools';
import { hLight } from '../../utils/haptics';

export default function Tools() {
  const router = useRouter();
  return (
    <GradientBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <Text style={[TEXT_STYLES.h1, { marginBottom: SPACING.lg }]}>Tools</Text>
          {TOOL_GROUPS.map((group) => (
            <View key={group.title} style={{ marginBottom: SPACING.xl }}>
              <Text style={[TEXT_STYLES.label, { marginBottom: SPACING.sm }]}>{group.title}</Text>
              <View style={styles.grid}>
                {group.tools.map((tool) => (
                  <Pressable
                    key={tool.slug}
                    accessibilityRole="button"
                    accessibilityLabel={tool.title}
                    onPress={() => { hLight(); router.push(`/tools/${tool.slug}`); }}
                    style={({ pressed }) => [styles.tile, pressed && { backgroundColor: COLORS.surfacePressed }]}
                  >
                    <Ionicons name={tool.icon} size={24} color={COLORS.primary} />
                    <Text style={styles.tileText} numberOfLines={2}>{tool.title}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </GradientBackground>
  );
}

const styles = themedStyles(() => ({
  body: { paddingHorizontal: SPACING.xl, paddingTop: SPACING.md, paddingBottom: 130 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  tile: {
    width: '31.5%', minHeight: 100, alignItems: 'center', justifyContent: 'center', padding: SPACING.sm,
    borderRadius: 20, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface,
  },
  tileText: { color: COLORS.textPrimary, fontFamily: FONT.medium, fontSize: 12, textAlign: 'center', marginTop: SPACING.sm },
}));
