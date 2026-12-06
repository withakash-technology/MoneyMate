import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, Easing } from 'react-native-reanimated';
import { COLORS, FONT, RADIUS, SHADOWS, SPACING } from '../../constants/theme';
import { hSelection } from '../../utils/haptics';

const Chip = ({ label, icon, color, selected, onPress, size = 'md' }) => {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const heights = { sm: 36, md: 44, lg: 48 };

  return (
    <Animated.View style={animStyle}>
      <Pressable
        onPressIn={() => { scale.value = withTiming(0.96, { duration: 90, easing: Easing.out(Easing.cubic) }); }}
        onPressOut={() => { scale.value = withTiming(1, { duration: 120, easing: Easing.out(Easing.cubic) }); }}
        onPress={() => { hSelection(); onPress?.(); }}
        accessibilityRole="button"
        accessibilityState={{ selected: !!selected }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: SPACING.lg - 2,
          height: heights[size],
          borderRadius: RADIUS.full,
          backgroundColor: selected ? (color || COLORS.primary) : COLORS.surface,
          borderWidth: 1,
          borderColor: selected ? (color || COLORS.primary) : COLORS.border,
        }}
      >
        {icon ? (
          <Ionicons
            name={icon}
            size={size === 'sm' ? 14 : 16}
            color={selected ? '#FFFFFF' : COLORS.textSecondary}
            style={{ marginRight: SPACING.sm - 2 }}
          />
        ) : null}
        <Text
          style={{
            color: selected ? '#FFFFFF' : COLORS.textSecondary,
            fontFamily: selected ? FONT.semibold : FONT.medium,
            fontSize: size === 'sm' ? 13 : 14,
          }}
        >
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
};

export default Chip;
