import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

// Rounded-square ("squircle") icon tile used for categories, quick actions and
// settings rows. One shape everywhere keeps the app visually calm. The tint is
// the category colour at low alpha; the glyph carries the full colour.
// Decorative: the text next to it names the thing, so hide it from screen readers.
const CategoryIcon = ({ name, color, size = 44, iconSize, solid = false, style }) => (
  <View
    accessible={false}
    importantForAccessibility="no-hide-descendants"
    style={[
      {
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.34),
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: solid ? color : `${color}22`,
      },
      style,
    ]}
  >
    <Ionicons name={name} size={iconSize || Math.round(size * 0.46)} color={solid ? '#FFFFFF' : color} />
  </View>
);

export default CategoryIcon;
