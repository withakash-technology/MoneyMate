import { StyleSheet } from 'react-native';

// MoneyMate theme: "Ember" — built from two brand colours, ink #141414 and
// signal red #F32716, blended. Two palettes (dark / light) share one set of
// token names.
//
// COLORS / GRADIENTS / SHADOWS are deliberately MUTABLE singletons: applyTheme()
// copies the active palette into them, so the many inline `COLORS.x` reads
// across the app pick up a new theme on the next render. Module-level
// StyleSheet.create calls would freeze the first palette forever, so screens
// declare styles with themedStyles() instead (see below).

const DARK = {
  // Ink #141414, with surfaces lifted by a few percent of the brand red so
  // the greys feel warm and "lit from the red" instead of dead neutral.
  bg: '#141414',
  bgElevated: '#1A1514',
  surface: '#1E1717',
  surfaceElevated: '#271C1B',
  surfacePressed: '#31221F',

  border: 'rgba(255, 232, 228, 0.09)',
  borderStrong: 'rgba(255, 232, 228, 0.18)',
  borderGlow: 'rgba(243, 39, 22, 0.38)',

  primary: '#F32716',
  primaryDark: '#C21A0C',
  primaryLight: '#FF5240',
  primaryGlow: 'rgba(243, 39, 22, 0.5)',

  accent: '#F2A93B',
  accentLight: '#F7C06A',
  accentGlow: 'rgba(242, 169, 59, 0.4)',

  income: '#3FB950',
  incomeBg: 'rgba(63, 185, 80, 0.12)',
  incomeBorder: 'rgba(63, 185, 80, 0.28)',
  expense: '#FF6A58',
  expenseBg: 'rgba(255, 106, 88, 0.12)',
  expenseBorder: 'rgba(255, 106, 88, 0.28)',

  warning: '#E8A317',
  warningBg: 'rgba(232, 163, 23, 0.12)',
  danger: '#FF6A58',
  success: '#3FB950',

  textPrimary: '#F6F1F0',
  textSecondary: '#AAA09E',
  textMuted: '#7D7472',
  textOnPrimary: '#FFFFFF',

  shimmer: 'rgba(255, 232, 228, 0.05)',
  overlay: 'rgba(20, 20, 20, 0.74)',
  tint: 'rgba(243, 39, 22, 0.15)', // soft primary wash for icon chips / badges
  tintBorder: 'rgba(243, 39, 22, 0.42)',
  track: 'rgba(255, 232, 228, 0.09)', // empty part of bars / switches
  handle: 'rgba(255, 232, 228, 0.2)',

  white: '#FFFFFF',
  black: '#000000',
  transparent: 'transparent',
};

const LIGHT = {
  // Same two colours inverted: white paper with a breath of red, ink #141414
  // for text, #F32716 for everything that should pop.
  bg: '#F5EFEE',
  bgElevated: '#F9F5F4',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfacePressed: '#F0E6E4',

  border: 'rgba(20, 20, 20, 0.09)',
  borderStrong: 'rgba(20, 20, 20, 0.2)',
  borderGlow: 'rgba(243, 39, 22, 0.38)',

  primary: '#F32716',
  primaryDark: '#C21A0C',
  primaryLight: '#FF5240',
  primaryGlow: 'rgba(243, 39, 22, 0.35)',

  accent: '#C47F0A',
  accentLight: '#DE9A25',
  accentGlow: 'rgba(196, 127, 10, 0.3)',

  income: '#1F8A3B',
  incomeBg: 'rgba(31, 138, 59, 0.10)',
  incomeBorder: 'rgba(31, 138, 59, 0.28)',
  expense: '#D91F0F',
  expenseBg: 'rgba(217, 31, 15, 0.08)',
  expenseBorder: 'rgba(217, 31, 15, 0.26)',

  warning: '#B7791F',
  warningBg: 'rgba(183, 121, 31, 0.12)',
  danger: '#D91F0F',
  success: '#1F8A3B',

  textPrimary: '#141414',
  textSecondary: '#5C5351',
  textMuted: '#8D8481',
  textOnPrimary: '#FFFFFF',

  shimmer: 'rgba(20, 20, 20, 0.05)',
  overlay: 'rgba(20, 20, 20, 0.45)',
  tint: 'rgba(243, 39, 22, 0.09)',
  tintBorder: 'rgba(243, 39, 22, 0.35)',
  track: 'rgba(20, 20, 20, 0.08)',
  handle: 'rgba(20, 20, 20, 0.2)',

  white: '#FFFFFF',
  black: '#000000',
  transparent: 'transparent',
};

// Red -> deep ember: the brand red bleeding into the ink.
const HERO = ['#FF5A44', '#F32716', '#8A1007'];

const DARK_GRADIENTS = {
  hero: HERO,
  heroAngles: { start: { x: 0, y: 0 }, end: { x: 1, y: 1 } },
  bgGlow: ['rgba(243, 39, 22, 0.14)', 'rgba(243, 39, 22, 0.03)', 'transparent'],
  income: ['rgba(63, 185, 80, 0.15)', 'rgba(63, 185, 80, 0.05)'],
  expense: ['rgba(255, 106, 88, 0.15)', 'rgba(255, 106, 88, 0.05)'],
  buttonPrimary: ['#FF4A36', '#E01F0F'],
  fab: ['#FF5A44', '#F32716'],
  glass: ['rgba(255, 232, 228, 0.06)', 'rgba(255, 232, 228, 0.02)'],
};

const LIGHT_GRADIENTS = {
  ...DARK_GRADIENTS,
  bgGlow: ['rgba(243, 39, 22, 0.08)', 'rgba(243, 39, 22, 0.02)', 'transparent'],
  income: ['rgba(31, 138, 59, 0.14)', 'rgba(31, 138, 59, 0.04)'],
  expense: ['rgba(217, 31, 15, 0.12)', 'rgba(217, 31, 15, 0.04)'],
  glass: ['rgba(20, 20, 20, 0.05)', 'rgba(20, 20, 20, 0.02)'],
};

const shadows = (ink, glow, strength) => ({
  card: { shadowColor: ink, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3 * strength, shadowRadius: 12, elevation: 6 },
  glow: { shadowColor: ink, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.28 * strength, shadowRadius: 18, elevation: 8 },
  glowAccent: { shadowColor: ink, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2 * strength, shadowRadius: 12, elevation: 6 },
  sheet: { shadowColor: ink, shadowOffset: { width: 0, height: -8 }, shadowOpacity: 0.4 * strength, shadowRadius: 24, elevation: 12 },
});
const DARK_SHADOWS = shadows('#000', '#F32716', 1);
const LIGHT_SHADOWS = shadows('#3A1512', '#F32716', 0.4);

export const COLORS = { ...DARK };
export const GRADIENTS = { ...DARK_GRADIENTS };
export const SHADOWS = { ...DARK_SHADOWS };

let scheme = 'dark';
let version = 0;

export const getScheme = () => scheme;
export const getThemeVersion = () => version;

// Switch the active palette. Bumps `version` so themedStyles caches rebuild;
// ThemeContext then remounts the UI tree so everything re-reads the values.
export const applyTheme = (next) => {
  const resolved = next === 'light' ? 'light' : 'dark';
  scheme = resolved;
  Object.assign(COLORS, resolved === 'light' ? LIGHT : DARK);
  Object.assign(GRADIENTS, resolved === 'light' ? LIGHT_GRADIENTS : DARK_GRADIENTS);
  Object.assign(SHADOWS, resolved === 'light' ? LIGHT_SHADOWS : DARK_SHADOWS);
  version += 1;
  return resolved;
};

// Drop-in for `StyleSheet.create({...})` at module level, written as a
// function so colours are read lazily and re-read after a theme change:
//
//   const styles = themedStyles(() => ({ card: { backgroundColor: COLORS.surface } }));
//
// `styles.card` is used exactly as before.
export const themedStyles = (factory) => {
  let cache = null;
  let builtFor = -1;
  return new Proxy({}, {
    get(_, key) {
      if (builtFor !== version) {
        cache = StyleSheet.create(factory());
        builtFor = version;
      }
      return cache[key];
    },
  });
};

export const SPACING = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
};

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  full: 9999,
};

export const FONT = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};

const buildTextStyles = () => ({
  displayLarge: { fontSize: 44, fontFamily: FONT.semibold, letterSpacing: -1.5, lineHeight: 50, color: COLORS.textPrimary },
  displayMedium: { fontSize: 36, fontFamily: FONT.semibold, letterSpacing: -1, lineHeight: 42, color: COLORS.textPrimary },

  amountLarge: { fontSize: 28, fontFamily: FONT.semibold, letterSpacing: -0.5, color: COLORS.textPrimary },
  amountMedium: { fontSize: 20, fontFamily: FONT.semibold, letterSpacing: -0.3, color: COLORS.textPrimary },
  amountSmall: { fontSize: 16, fontFamily: FONT.medium, color: COLORS.textPrimary },

  h1: { fontSize: 28, fontFamily: FONT.bold, letterSpacing: -0.8, color: COLORS.textPrimary },
  h2: { fontSize: 22, fontFamily: FONT.semibold, letterSpacing: -0.4, color: COLORS.textPrimary },
  h3: { fontSize: 17, fontFamily: FONT.medium, color: COLORS.textPrimary },

  bodyLarge: { fontSize: 16, fontFamily: FONT.regular, lineHeight: 24, color: COLORS.textPrimary },
  body: { fontSize: 14, fontFamily: FONT.regular, lineHeight: 20, color: COLORS.textPrimary },
  bodySmall: { fontSize: 13, fontFamily: FONT.regular, lineHeight: 18, color: COLORS.textSecondary },

  label: { fontSize: 11, fontFamily: FONT.semibold, letterSpacing: 1.4, textTransform: 'uppercase', color: COLORS.textSecondary },
  caption: { fontSize: 12, fontFamily: FONT.regular, color: COLORS.textMuted },
});

// Getter-backed so each read reflects the active palette; rebuilt only when
// the theme version changes.
export const TEXT_STYLES = {};
let textCache = null;
let textBuiltFor = -1;
Object.keys(buildTextStyles()).forEach((key) => {
  Object.defineProperty(TEXT_STYLES, key, {
    enumerable: true,
    get() {
      if (textBuiltFor !== version) {
        textCache = buildTextStyles();
        textBuiltFor = version;
      }
      return textCache[key];
    },
  });
});

export default { COLORS, GRADIENTS, SHADOWS, SPACING, RADIUS, FONT, TEXT_STYLES };
