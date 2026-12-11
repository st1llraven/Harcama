import { createContext, createElement, ReactNode, useContext, useMemo } from 'react';
import { Platform, StyleSheet, TextStyle, useColorScheme, ViewStyle } from 'react-native';
import { ThemeMode } from '../types/budget';

export const LIQUID_GLASS_WEB: ViewStyle =
  Platform.OS === 'web'
    ? ({
        backdropFilter: 'blur(24px) saturate(170%)',
        WebkitBackdropFilter: 'blur(24px) saturate(170%)',
      } as unknown as ViewStyle)
    : {};

export const LIQUID_GLASS_CARD_DARK_WEB: ViewStyle =
  Platform.OS === 'web'
    ? ({
        backdropFilter: 'blur(22px) saturate(160%)',
        WebkitBackdropFilter: 'blur(22px) saturate(160%)',
        backgroundImage:
          'linear-gradient(155deg, rgba(255, 255, 255, 0.09) 0%, rgba(255, 255, 255, 0.02) 55%, rgba(59, 130, 246, 0.04) 100%)',
      } as unknown as ViewStyle)
    : {};

export const LIQUID_GLASS_CARD_LIGHT_WEB: ViewStyle =
  Platform.OS === 'web'
    ? ({
        backdropFilter: 'blur(20px) saturate(155%)',
        WebkitBackdropFilter: 'blur(20px) saturate(155%)',
        backgroundImage:
          'linear-gradient(155deg, rgba(255, 255, 255, 0.86) 0%, rgba(255, 255, 255, 0.62) 100%)',
      } as unknown as ViewStyle)
    : {};

export const FONT_FAMILY = Platform.select({
  ios: 'PlusJakartaSans_600SemiBold',
  android: 'PlusJakartaSans_600SemiBold',
  web: "'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  default: 'sans-serif',
});

export const FONT_MEDIUM = Platform.select({
  ios: 'PlusJakartaSans_500Medium',
  android: 'PlusJakartaSans_500Medium',
  web: "'Plus Jakarta Sans', 'Inter', sans-serif",
  default: 'sans-serif',
});

export const FONT_SEMIBOLD = Platform.select({
  ios: 'PlusJakartaSans_600SemiBold',
  android: 'PlusJakartaSans_600SemiBold',
  web: "'Plus Jakarta Sans', 'Inter', sans-serif",
  default: 'sans-serif',
});

export const FONT_BOLD = Platform.select({
  ios: 'PlusJakartaSans_700Bold',
  android: 'PlusJakartaSans_700Bold',
  web: "'Plus Jakarta Sans', 'Inter', sans-serif",
  default: 'sans-serif',
});

export const FONT_EXTRABOLD = Platform.select({
  ios: 'PlusJakartaSans_800ExtraBold',
  android: 'PlusJakartaSans_800ExtraBold',
  web: "'Plus Jakarta Sans', 'Inter', sans-serif",
  default: 'sans-serif',
});

export function fontWeightStyle(weight: '500' | '600' | '700' | '800'): TextStyle {
  if (Platform.OS === 'web') {
    return { fontFamily: FONT_FAMILY, fontWeight: weight };
  }
  const map: Record<'500' | '600' | '700' | '800', string | undefined> = {
    '500': FONT_MEDIUM,
    '600': FONT_SEMIBOLD,
    '700': FONT_BOLD,
    '800': FONT_EXTRABOLD,
  };
  return { fontFamily: map[weight] };
}

export const LIGHT_COLORS = {
  bg: '#F3F6FC',
  card: 'rgba(255, 255, 255, 0.72)',
  text: '#09111E',
  subtext: '#5B6B82',
  border: 'rgba(255, 255, 255, 0.85)',
  primary: '#1D4ED8',
  primarySoft: 'rgba(37, 99, 235, 0.12)',
  green: '#059669',
  greenSoft: 'rgba(5, 150, 105, 0.12)',
  red: '#DC2626',
  redSoft: 'rgba(220, 38, 38, 0.12)',
  amber: '#B45309',
  amberSoft: 'rgba(180, 83, 9, 0.12)',
  noSpend: '#0891B2',
  noSpendSoft: 'rgba(8, 145, 178, 0.13)',
  neutralSoft: 'rgba(255, 255, 255, 0.56)',
  ctaBg: '#0B0F19',
  ctaText: '#FFFFFF',
  heroBg: 'rgba(255, 255, 255, 0.42)',
  heroMid: '#E3ECFA',
  heroAccent: '#3B82F6',
  heroGlow: '#60A5FA',
  heroBloom: '#93C5FD',
  heroText: '#09111E',
  heroSubtext: 'rgba(9, 17, 30, 0.64)',
  heroMuted: 'rgba(9, 17, 30, 0.46)',
  heroGlass: 'rgba(255, 255, 255, 0.62)',
  heroGlassBorder: 'rgba(255, 255, 255, 0.92)',
  heroDivider: 'rgba(15, 23, 42, 0.10)',
  heroPositive: '#059669',
  heroNegative: '#DC2626',
  heroAccentText: '#1D4ED8',
};

export type ThemeColors = typeof LIGHT_COLORS;

export const DARK_COLORS: ThemeColors = {
  bg: '#050811',
  card: 'rgba(14, 22, 42, 0.58)',
  text: '#F8FAFC',
  subtext: '#94A3B8',
  border: 'rgba(255, 255, 255, 0.12)',
  primary: '#60A5FA',
  primarySoft: 'rgba(59, 130, 246, 0.18)',
  green: '#34D399',
  greenSoft: 'rgba(52, 211, 153, 0.16)',
  red: '#FB7185',
  redSoft: 'rgba(251, 113, 133, 0.16)',
  amber: '#FBBF24',
  amberSoft: 'rgba(251, 191, 36, 0.16)',
  noSpend: '#22D3EE',
  noSpendSoft: 'rgba(34, 211, 238, 0.16)',
  neutralSoft: 'rgba(255, 255, 255, 0.075)',
  ctaBg: '#FFFFFF',
  ctaText: '#060912',
  heroBg: 'rgba(10, 18, 38, 0.55)',
  heroMid: '#0A1938',
  heroAccent: '#0B49B5',
  heroGlow: '#2563EB',
  heroBloom: '#38BDF8',
  heroText: '#FFFFFF',
  heroSubtext: 'rgba(255, 255, 255, 0.72)',
  heroMuted: 'rgba(255, 255, 255, 0.50)',
  heroGlass: 'rgba(255, 255, 255, 0.09)',
  heroGlassBorder: 'rgba(255, 255, 255, 0.20)',
  heroDivider: 'rgba(255, 255, 255, 0.14)',
  heroPositive: '#6EE7B7',
  heroNegative: '#FDA4AF',
  heroAccentText: '#93C5FD',
};

export const OBSIDIAN_COLORS = DARK_COLORS;
export const COLORS = DARK_COLORS;

interface ThemeContextValue {
  mode: ThemeMode;
  setMode: (next: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'dark',
  setMode: () => {},
});

export function ThemeProvider({
  mode,
  onChangeMode,
  children,
}: {
  mode: ThemeMode;
  onChangeMode: (next: ThemeMode) => void;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ mode, setMode: onChangeMode }), [mode, onChangeMode]);
  return createElement(ThemeContext.Provider, { value }, children);
}

export function createSharedStyles(colors: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
    scrollContent: {
      padding: 16,
      paddingBottom: 112,
      gap: 16,
      width: '100%',
      maxWidth: 680,
      alignSelf: 'center',
    },
    card: {
      backgroundColor: isDark
        ? 'rgba(16, 25, 48, 0.58)'
        : 'rgba(255, 255, 255, 0.72)',
      borderRadius: 26,
      padding: 18,
      borderWidth: 1,
      borderColor: isDark
        ? 'rgba(255, 255, 255, 0.11)'
        : 'rgba(255, 255, 255, 0.88)',
      borderTopColor: isDark
        ? 'rgba(255, 255, 255, 0.22)'
        : 'rgba(255, 255, 255, 1)',
      shadowColor: isDark ? '#000000' : '#1E3A8A',
      shadowOpacity: isDark ? 0.36 : 0.08,
      shadowRadius: isDark ? 24 : 20,
      shadowOffset: { width: 0, height: isDark ? 10 : 8 },
      elevation: isDark ? 5 : 3,
      ...(isDark ? LIQUID_GLASS_CARD_DARK_WEB : LIQUID_GLASS_CARD_LIGHT_WEB),
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 14,
      gap: 8,
    },
    sectionTitle: {
      ...fontWeightStyle('700'),
      fontSize: 18,
      letterSpacing: -0.45,
      color: colors.text,
    },
    addButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.neutralSoft,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 13,
      paddingVertical: 8,
      borderRadius: 999,
      flexShrink: 0,
    },
    addButtonText: {
      ...fontWeightStyle('700'),
      fontSize: 13,
      letterSpacing: -0.15,
      color: colors.text,
    },
    rowItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 13.5,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: isDark
        ? 'rgba(255, 255, 255, 0.09)'
        : 'rgba(15, 23, 42, 0.08)',
      gap: 8,
    },
    rowTitle: {
      ...fontWeightStyle('600'),
      fontSize: 15.5,
      letterSpacing: -0.3,
      color: colors.text,
    },
    rowSub: {
      ...fontWeightStyle('500'),
      fontSize: 12.5,
      color: colors.subtext,
      marginTop: 2.5,
    },
    emptyText: {
      ...fontWeightStyle('500'),
      fontSize: 13,
      color: colors.subtext,
      textAlign: 'center',
      paddingVertical: 14,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: isDark ? 'rgba(2, 5, 14, 0.68)' : 'rgba(15, 23, 42, 0.42)',
      justifyContent: 'flex-end',
    },
    modalSheet: {
      backgroundColor: isDark
        ? 'rgba(13, 21, 40, 0.78)'
        : 'rgba(255, 255, 255, 0.84)',
      borderTopLeftRadius: 32,
      borderTopRightRadius: 32,
      borderTopWidth: 1,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderColor: isDark
        ? 'rgba(255, 255, 255, 0.16)'
        : 'rgba(255, 255, 255, 0.92)',
      borderTopColor: isDark
        ? 'rgba(255, 255, 255, 0.30)'
        : 'rgba(255, 255, 255, 1)',
      paddingHorizontal: 20,
      paddingBottom: 24,
      paddingTop: 12,
      maxHeight: '90%',
      overflow: 'hidden',
      ...LIQUID_GLASS_WEB,
    },
    modalTitle: {
      ...fontWeightStyle('800'),
      fontSize: 20,
      letterSpacing: -0.5,
      color: colors.text,
      marginBottom: 14,
    },
    label: {
      ...fontWeightStyle('700'),
      fontSize: 11,
      letterSpacing: 0.9,
      textTransform: 'uppercase',
      color: colors.subtext,
      marginBottom: 6,
      marginTop: 12,
    },
    input: {
      ...fontWeightStyle('600'),
      backgroundColor: colors.neutralSoft,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 16,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 15.5,
      color: colors.text,
    },
    modalActions: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 20,
    },
    btnPrimary: {
      flex: 1,
      backgroundColor: colors.ctaBg,
      borderRadius: 999,
      paddingVertical: 14,
      alignItems: 'center',
    },
    btnPrimaryText: {
      ...fontWeightStyle('700'),
      color: colors.ctaText,
      fontSize: 15,
      letterSpacing: -0.2,
    },
    btnSecondary: {
      flex: 1,
      backgroundColor: colors.neutralSoft,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 999,
      paddingVertical: 14,
      alignItems: 'center',
    },
    btnSecondaryText: {
      ...fontWeightStyle('600'),
      color: colors.text,
      fontSize: 15,
    },
    btnDangerOutline: {
      borderRadius: 999,
      paddingVertical: 12,
      alignItems: 'center',
      marginTop: 10,
      borderWidth: 1,
      borderColor: colors.red,
    },
    btnDangerText: {
      ...fontWeightStyle('600'),
      color: colors.red,
      fontSize: 14,
    },
    errorText: {
      ...fontWeightStyle('600'),
      color: colors.red,
      fontSize: 12,
      marginTop: 8,
    },
  });
}

export const sharedStyles = createSharedStyles(DARK_COLORS, true);

export function useAppTheme() {
  const systemScheme = useColorScheme();
  const { mode, setMode } = useContext(ThemeContext);
  const isDark =
    mode === 'dark' ? true : mode === 'light' ? false : systemScheme !== 'light';
  const colors = isDark ? DARK_COLORS : LIGHT_COLORS;
  const styles = useMemo(() => createSharedStyles(colors, isDark), [colors, isDark]);
  return { colors, sharedStyles: styles, isDark, themeMode: mode, setThemeMode: setMode };
}
