import { createContext, createElement, ReactNode, useContext, useMemo } from 'react';
import { Platform, StyleSheet, useColorScheme, ViewStyle } from 'react-native';
import { ThemeMode } from '../types/budget';

export const LIQUID_GLASS_WEB: ViewStyle =
  Platform.OS === 'web'
    ? ({
        backdropFilter: 'blur(22px) saturate(165%)',
        WebkitBackdropFilter: 'blur(22px) saturate(165%)',
      } as unknown as ViewStyle)
    : {};

export const LIQUID_GLASS_CARD_DARK_WEB: ViewStyle =
  Platform.OS === 'web'
    ? ({
        backdropFilter: 'blur(18px) saturate(150%)',
        WebkitBackdropFilter: 'blur(18px) saturate(150%)',
        backgroundImage:
          'linear-gradient(180deg, rgba(255, 255, 255, 0.055) 0%, rgba(255, 255, 255, 0.015) 100%)',
      } as unknown as ViewStyle)
    : {};

export const LIQUID_GLASS_CARD_LIGHT_WEB: ViewStyle =
  Platform.OS === 'web'
    ? ({
        backdropFilter: 'blur(16px) saturate(140%)',
        WebkitBackdropFilter: 'blur(16px) saturate(140%)',
        backgroundImage:
          'linear-gradient(180deg, rgba(255, 255, 255, 0.96) 0%, rgba(248, 250, 252, 0.88) 100%)',
      } as unknown as ViewStyle)
    : {};

export const FONT_FAMILY = Platform.select({
  ios: 'System',
  android: 'sans-serif',
  web: "'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  default: 'sans-serif',
});

export const LIGHT_COLORS = {
  bg: '#F4F6FA',
  card: '#FFFFFF',
  text: '#0B1220',
  subtext: '#64748B',
  border: 'rgba(15, 23, 42, 0.08)',
  primary: '#1D4ED8',
  primarySoft: '#EFF6FF',
  green: '#059669',
  greenSoft: '#ECFDF5',
  red: '#DC2626',
  redSoft: '#FEF2F2',
  amber: '#B45309',
  amberSoft: '#FFFBEB',
  neutralSoft: '#EDF0F5',
  ctaBg: '#0B0F19',
  ctaText: '#FFFFFF',
  heroBg: '#EEF3FC',
  heroMid: '#E3ECFA',
  heroAccent: '#3B82F6',
  heroGlow: '#60A5FA',
  heroBloom: '#93C5FD',
  heroText: '#0B1220',
  heroSubtext: 'rgba(11, 18, 32, 0.64)',
  heroMuted: 'rgba(11, 18, 32, 0.46)',
  heroGlass: 'rgba(255, 255, 255, 0.76)',
  heroGlassBorder: 'rgba(15, 23, 42, 0.09)',
  heroDivider: 'rgba(15, 23, 42, 0.10)',
  heroPositive: '#059669',
  heroNegative: '#DC2626',
  heroAccentText: '#1D4ED8',
};

export type ThemeColors = typeof LIGHT_COLORS;

export const DARK_COLORS: ThemeColors = {
  bg: '#060912',
  card: '#0D1322',
  text: '#F8FAFC',
  subtext: '#8B9BB4',
  border: 'rgba(255, 255, 255, 0.085)',
  primary: '#3B82F6',
  primarySoft: 'rgba(59, 130, 246, 0.16)',
  green: '#34D399',
  greenSoft: 'rgba(52, 211, 153, 0.14)',
  red: '#FB7185',
  redSoft: 'rgba(251, 113, 133, 0.14)',
  amber: '#FBBF24',
  amberSoft: 'rgba(251, 191, 36, 0.14)',
  neutralSoft: '#131C31',
  ctaBg: '#FFFFFF',
  ctaText: '#060912',
  heroBg: '#060912',
  heroMid: '#0A1938',
  heroAccent: '#0B49B5',
  heroGlow: '#2563EB',
  heroBloom: '#38BDF8',
  heroText: '#FFFFFF',
  heroSubtext: 'rgba(255, 255, 255, 0.72)',
  heroMuted: 'rgba(255, 255, 255, 0.52)',
  heroGlass: 'rgba(255, 255, 255, 0.09)',
  heroGlassBorder: 'rgba(255, 255, 255, 0.16)',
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
      paddingBottom: 108,
      gap: 16,
      width: '100%',
      maxWidth: 680,
      alignSelf: 'center',
    },
    card: {
      backgroundColor: isDark ? 'rgba(13, 19, 34, 0.82)' : 'rgba(255, 255, 255, 0.94)',
      borderRadius: 24,
      padding: 16,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(15, 23, 42, 0.07)',
      borderTopColor: isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.95)',
      shadowColor: isDark ? '#000000' : '#0F172A',
      shadowOpacity: isDark ? 0.34 : 0.05,
      shadowRadius: isDark ? 22 : 16,
      shadowOffset: { width: 0, height: isDark ? 10 : 6 },
      elevation: isDark ? 4 : 2,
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
      fontFamily: FONT_FAMILY,
      fontSize: 17.5,
      fontWeight: '700',
      letterSpacing: -0.4,
      color: colors.text,
    },
    addButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.neutralSoft,
      paddingHorizontal: 13,
      paddingVertical: 8,
      borderRadius: 999,
      flexShrink: 0,
    },
    addButtonText: {
      fontFamily: FONT_FAMILY,
      fontSize: 13,
      fontWeight: '700',
      letterSpacing: -0.15,
      color: colors.text,
    },
    rowItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 13,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      gap: 8,
    },
    rowTitle: {
      fontFamily: FONT_FAMILY,
      fontSize: 15,
      fontWeight: '600',
      letterSpacing: -0.25,
      color: colors.text,
    },
    rowSub: {
      fontFamily: FONT_FAMILY,
      fontSize: 12.5,
      fontWeight: '500',
      color: colors.subtext,
      marginTop: 2,
    },
    emptyText: {
      fontFamily: FONT_FAMILY,
      fontSize: 13,
      fontWeight: '500',
      color: colors.subtext,
      textAlign: 'center',
      paddingVertical: 14,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: isDark ? 'rgba(2, 5, 14, 0.72)' : 'rgba(15, 23, 42, 0.48)',
      justifyContent: 'flex-end',
    },
    modalSheet: {
      backgroundColor: isDark ? 'rgba(13, 19, 34, 0.94)' : 'rgba(255, 255, 255, 0.97)',
      borderTopLeftRadius: 30,
      borderTopRightRadius: 30,
      borderTopWidth: 1,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.13)' : 'rgba(15, 23, 42, 0.08)',
      borderTopColor: isDark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(255, 255, 255, 1)',
      paddingHorizontal: 20,
      paddingBottom: 24,
      paddingTop: 12,
      maxHeight: '90%',
      ...LIQUID_GLASS_WEB,
    },
    modalTitle: {
      fontFamily: FONT_FAMILY,
      fontSize: 19,
      fontWeight: '700',
      letterSpacing: -0.45,
      color: colors.text,
      marginBottom: 14,
    },
    label: {
      fontFamily: FONT_FAMILY,
      fontSize: 12,
      fontWeight: '600',
      letterSpacing: 0.15,
      color: colors.subtext,
      marginBottom: 6,
      marginTop: 10,
    },
    input: {
      fontFamily: FONT_FAMILY,
      backgroundColor: colors.neutralSoft,
      borderRadius: 16,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 15,
      fontWeight: '500',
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
      fontFamily: FONT_FAMILY,
      color: colors.ctaText,
      fontWeight: '700',
      fontSize: 14.5,
    },
    btnSecondary: {
      flex: 1,
      backgroundColor: colors.neutralSoft,
      borderRadius: 999,
      paddingVertical: 14,
      alignItems: 'center',
    },
    btnSecondaryText: {
      fontFamily: FONT_FAMILY,
      color: colors.text,
      fontWeight: '600',
      fontSize: 14.5,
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
      fontFamily: FONT_FAMILY,
      color: colors.red,
      fontWeight: '600',
      fontSize: 14,
    },
    errorText: {
      fontFamily: FONT_FAMILY,
      color: colors.red,
      fontWeight: '500',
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
