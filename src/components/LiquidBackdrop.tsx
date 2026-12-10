import { Platform, StyleSheet, View, ViewStyle } from 'react-native';
import { useAppTheme } from '../theme/styles';

export type LiquidBackdropVariant = 'hero' | 'compact' | 'bubble' | 'card';

interface LiquidBackdropProps {
  variant?: LiquidBackdropVariant;
  accent?: 'sapphire' | 'emerald' | 'indigo' | 'violet';
}

const DARK_WEB_GRADIENTS: Record<LiquidBackdropVariant, string> = {
  hero: [
    'radial-gradient(ellipse 90% 70% at 50% 112%, rgba(56, 189, 248, 0.26) 0%, rgba(59, 130, 246, 0.14) 38%, rgba(99, 102, 241, 0.05) 68%, transparent 100%)',
    'radial-gradient(ellipse 55% 45% at 86% 6%, rgba(167, 139, 250, 0.11) 0%, transparent 65%)',
    'linear-gradient(180deg, #060912 0%, #091226 48%, #0E1F42 86%, #122854 100%)',
  ].join(', '),
  compact: [
    'radial-gradient(ellipse 85% 80% at 50% 118%, rgba(56, 189, 248, 0.22) 0%, rgba(59, 130, 246, 0.11) 45%, transparent 82%)',
    'radial-gradient(ellipse 50% 50% at 12% 0%, rgba(129, 140, 248, 0.09) 0%, transparent 65%)',
    'linear-gradient(180deg, #060912 0%, #091329 55%, #0F2247 100%)',
  ].join(', '),
  bubble: [
    'radial-gradient(ellipse 80% 70% at 50% 105%, rgba(56, 189, 248, 0.24) 0%, rgba(99, 102, 241, 0.12) 48%, transparent 85%)',
    'linear-gradient(180deg, #070C1A 0%, #0B1733 58%, #10234A 100%)',
  ].join(', '),
  card: 'linear-gradient(135deg, rgba(255, 255, 255, 0.13) 0%, rgba(255, 255, 255, 0.03) 45%, rgba(59, 130, 246, 0.12) 100%)',
};

const LIGHT_WEB_GRADIENTS: Record<LiquidBackdropVariant, string> = {
  hero: [
    'radial-gradient(ellipse 90% 72% at 50% 112%, rgba(59, 130, 246, 0.20) 0%, rgba(96, 165, 250, 0.11) 42%, rgba(165, 180, 252, 0.04) 72%, transparent 100%)',
    'radial-gradient(ellipse 55% 45% at 88% 8%, rgba(129, 140, 248, 0.12) 0%, transparent 68%)',
    'linear-gradient(180deg, #EEF3FC 0%, #E6EFFD 52%, #DAE8FE 100%)',
  ].join(', '),
  compact: [
    'radial-gradient(ellipse 85% 80% at 50% 118%, rgba(59, 130, 246, 0.17) 0%, rgba(96, 165, 250, 0.08) 48%, transparent 85%)',
    'radial-gradient(ellipse 50% 50% at 12% 0%, rgba(129, 140, 248, 0.10) 0%, transparent 65%)',
    'linear-gradient(180deg, #EEF3FC 0%, #E4EEFD 58%, #DBE8FE 100%)',
  ].join(', '),
  bubble: [
    'radial-gradient(ellipse 80% 75% at 50% 108%, rgba(59, 130, 246, 0.18) 0%, rgba(99, 102, 241, 0.09) 48%, transparent 85%)',
    'linear-gradient(180deg, #EEF4FE 0%, #E1ECFD 58%, #D6E6FE 100%)',
  ].join(', '),
  card: 'linear-gradient(135deg, rgba(255, 255, 255, 0.94) 0%, rgba(238, 244, 255, 0.85) 100%)',
};

const DARK_CARD_ACCENTS: Record<NonNullable<LiquidBackdropProps['accent']>, string> = {
  sapphire: [
    'radial-gradient(circle at 92% 8%, rgba(56, 189, 248, 0.30) 0%, rgba(37, 99, 235, 0.12) 42%, transparent 72%)',
    'linear-gradient(135deg, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.02) 48%, rgba(15, 23, 42, 0.35) 100%)',
  ].join(', '),
  emerald: [
    'radial-gradient(circle at 92% 8%, rgba(52, 211, 153, 0.28) 0%, rgba(16, 185, 129, 0.11) 42%, transparent 72%)',
    'linear-gradient(135deg, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.02) 48%, rgba(15, 23, 42, 0.35) 100%)',
  ].join(', '),
  indigo: [
    'radial-gradient(circle at 92% 8%, rgba(129, 140, 248, 0.30) 0%, rgba(99, 102, 241, 0.12) 42%, transparent 72%)',
    'linear-gradient(135deg, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.02) 48%, rgba(15, 23, 42, 0.35) 100%)',
  ].join(', '),
  violet: [
    'radial-gradient(circle at 92% 8%, rgba(192, 132, 252, 0.26) 0%, rgba(139, 92, 246, 0.10) 42%, transparent 72%)',
    'linear-gradient(135deg, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.02) 48%, rgba(15, 23, 42, 0.35) 100%)',
  ].join(', '),
};

const LIGHT_CARD_ACCENTS: Record<NonNullable<LiquidBackdropProps['accent']>, string> = {
  sapphire: [
    'radial-gradient(circle at 92% 8%, rgba(59, 130, 246, 0.22) 0%, rgba(96, 165, 250, 0.09) 45%, transparent 74%)',
    'linear-gradient(135deg, rgba(255, 255, 255, 0.96) 0%, rgba(241, 246, 255, 0.90) 100%)',
  ].join(', '),
  emerald: [
    'radial-gradient(circle at 92% 8%, rgba(16, 185, 129, 0.20) 0%, rgba(52, 211, 153, 0.08) 45%, transparent 74%)',
    'linear-gradient(135deg, rgba(255, 255, 255, 0.96) 0%, rgba(239, 252, 247, 0.90) 100%)',
  ].join(', '),
  indigo: [
    'radial-gradient(circle at 92% 8%, rgba(99, 102, 241, 0.20) 0%, rgba(129, 140, 248, 0.08) 45%, transparent 74%)',
    'linear-gradient(135deg, rgba(255, 255, 255, 0.96) 0%, rgba(242, 243, 255, 0.90) 100%)',
  ].join(', '),
  violet: [
    'radial-gradient(circle at 92% 8%, rgba(139, 92, 246, 0.18) 0%, rgba(167, 139, 250, 0.08) 45%, transparent 74%)',
    'linear-gradient(135deg, rgba(255, 255, 255, 0.96) 0%, rgba(246, 242, 255, 0.90) 100%)',
  ].join(', '),
};

/**
 * Yumuşak fade/gradyen ve Liquid Glass arka plan katmanı.
 * Açık ve Koyu temaya otomatik uyum sağlar.
 */
export default function LiquidBackdrop({
  variant = 'hero',
  accent = 'sapphire',
}: LiquidBackdropProps) {
  const { isDark } = useAppTheme();

  if (Platform.OS === 'web') {
    const bgImage =
      variant === 'card'
        ? (isDark ? DARK_CARD_ACCENTS : LIGHT_CARD_ACCENTS)[accent]
        : (isDark ? DARK_WEB_GRADIENTS : LIGHT_WEB_GRADIENTS)[variant];

    const webStyle = {
      backgroundImage: bgImage,
    } as unknown as ViewStyle;

    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, webStyle]} />;
  }

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View
        style={[
          nativeStyles.fadeMid,
          {
            backgroundColor: isDark
              ? 'rgba(14, 35, 77, 0.42)'
              : 'rgba(191, 219, 254, 0.34)',
          },
        ]}
      />
      <View
        style={[
          nativeStyles.fadeLow,
          {
            backgroundColor: isDark
              ? 'rgba(37, 99, 235, 0.16)'
              : 'rgba(147, 197, 253, 0.24)',
          },
        ]}
      />
      <View
        style={[
          nativeStyles.fadeEdge,
          {
            backgroundColor: isDark
              ? 'rgba(56, 189, 248, 0.12)'
              : 'rgba(59, 130, 246, 0.12)',
          },
        ]}
      />
    </View>
  );
}

const nativeStyles = StyleSheet.create({
  fadeMid: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '62%',
  },
  fadeLow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '36%',
  },
  fadeEdge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '16%',
  },
});
