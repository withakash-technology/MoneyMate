import React from 'react';
import Svg, { Circle, Path, G } from 'react-native-svg';
import { COLORS, getScheme } from '../constants/theme';

// The MoneyMate mark: a geometric lowercase "m" with a red full stop on a
// round disc — the same visual language as withakash.dev's "a.". Cream disc
// with ink letter in dark mode; inverted in light mode so it always has
// contrast. The red dot never changes. Source art: assets/logo/*.svg.
const Logo = ({ size = 96 }) => {
  const light = getScheme() === 'light';
  const disc = light ? '#141414' : '#F1EADF';
  const ink = light ? '#F1EADF' : '#141414';
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Circle cx="50" cy="50" r="50" fill={disc} />
      <G
        transform="translate(-7,-3.8)"
        fill="none"
        stroke={ink}
        strokeWidth={9}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <Path d="M30 68 V50 C30 36 50 36 50 50 V68" />
        <Path d="M50 50 C50 36 70 36 70 50 V68" />
      </G>
      <Circle cx="76.5" cy="63.2" r="5.6" fill={COLORS.primary} />
    </Svg>
  );
};

export default Logo;
