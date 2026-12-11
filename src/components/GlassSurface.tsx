import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { ReactNode } from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useAppTheme } from '../theme/styles';

interface GlassSurfaceProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  intensity?: number;
  preferLiquidGlass?: boolean;
  tintOverlayColor?: string;
}

function canUseNativeLiquidGlass(): boolean {
  if (Platform.OS !== 'ios') return false;
  try {
    return isLiquidGlassAvailable();
  } catch {
    return false;
  }
}

/**
 * Platformlar arası gerçek Glassmorphism / Liquid Glass yüzeyi:
 * - iOS 26+: Apple Liquid Glass (`GlassView`)
 * - iOS 16–25 & Android: Donanım hızlandırmalı `BlurView` + saydam kristal cam kenarlığı
 * - Web: CSS `backdrop-filter: blur(...) saturate(190%)` + diyagonal cam yansıması
 */
export default function GlassSurface({
  children,
  style,
  intensity = 46,
  preferLiquidGlass = true,
  tintOverlayColor,
}: GlassSurfaceProps) {
  const { isDark } = useAppTheme();

  const defaultTint = isDark
    ? 'rgba(18, 28, 54, 0.34)'
    : 'rgba(255, 255, 255, 0.48)';

  const glassBorderStyle: ViewStyle = {
    borderWidth: 1,
    borderColor: isDark
      ? 'rgba(255, 255, 255, 0.16)'
      : 'rgba(255, 255, 255, 0.88)',
    borderTopColor: isDark
      ? 'rgba(255, 255, 255, 0.34)'
      : 'rgba(255, 255, 255, 1)',
    overflow: 'hidden',
  };

  if (Platform.OS === 'web') {
    const blurPx = Math.max(18, Math.round(intensity * 0.56));
    const webStyle = {
      backgroundColor: tintOverlayColor ?? defaultTint,
      backgroundImage: isDark
        ? 'linear-gradient(150deg, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.02) 48%, rgba(56, 189, 248, 0.05) 100%)'
        : 'linear-gradient(150deg, rgba(255, 255, 255, 0.72) 0%, rgba(255, 255, 255, 0.32) 100%)',
      backdropFilter: `blur(${blurPx}px) saturate(190%)`,
      WebkitBackdropFilter: `blur(${blurPx}px) saturate(190%)`,
    } as unknown as ViewStyle;

    return <View style={[glassBorderStyle, webStyle, style]}>{children}</View>;
  }

  if (preferLiquidGlass && canUseNativeLiquidGlass()) {
    return (
      <GlassView
        glassEffectStyle="regular"
        tintColor={
          tintOverlayColor ??
          (isDark ? 'rgba(16, 26, 50, 0.30)' : 'rgba(255, 255, 255, 0.38)')
        }
        style={[glassBorderStyle, style]}
      >
        {children}
      </GlassView>
    );
  }

  return (
    <BlurView
      intensity={intensity}
      tint={isDark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'}
      style={[glassBorderStyle, style]}
    >
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: tintOverlayColor ?? defaultTint },
        ]}
      />
      {children}
    </BlurView>
  );
}
