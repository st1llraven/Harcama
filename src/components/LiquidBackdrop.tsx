import { LinearGradient } from 'expo-linear-gradient';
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

const NATIVE_DARK_VARIANTS: Record<
  Exclude<LiquidBackdropVariant, 'card'>,
  readonly [string, string, ...string[]]
> = {
  hero: ['#060912', '#091228', '#0E224C', '#163570'],
  compact: ['#060912', '#0A1530', '#122A5C'],
  bubble: ['#070C1A', '#0C1A3B', '#15316A'],
};

const NATIVE_LIGHT_VARIANTS: Record<
  Exclude<LiquidBackdropVariant, 'card'>,
  readonly [string, string, ...string[]]
> = {
  hero: ['#F2F6FE', '#E7EFFD', '#DAE7FD', '#CCE0FC'],
  compact: ['#F2F6FE', '#E6EFFD', '#D7E5FD'],
  bubble: ['#F0F5FE', '#E2ECFD', '#D3E3FC'],
};

const NATIVE_DARK_CARDS: Record<
  NonNullable<LiquidBackdropProps['accent']>,
  readonly [string, string, ...string[]]
> = {
  sapphire: ['rgba(255,255,255,0.10)', 'rgba(15,23,42,0.22)', 'rgba(37,99,235,0.28)'],
  emerald: ['rgba(255,255,255,0.10)', 'rgba(15,23,42,0.22)', 'rgba(16,185,129,0.26)'],
  indigo: ['rgba(255,255,255,0.10)', 'rgba(15,23,42,0.22)', 'rgba(99,102,241,0.28)'],
  violet: ['rgba(255,255,255,0.10)', 'rgba(15,23,42,0.22)', 'rgba(139,92,246,0.26)'],
};

const NATIVE_LIGHT_CARDS: Record<
  NonNullable<LiquidBackdropProps['accent']>,
  readonly [string, string, ...string[]]
> = {
  sapphire: ['#FFFFFF', '#F3F7FF', '#E2ECFE'],
  emerald: ['#FFFFFF', '#F2FCF8', '#DCF7EC'],
  indigo: ['#FFFFFF', '#F4F4FF', '#E4E6FE'],
  violet: ['#FFFFFF', '#F7F3FF', '#EAE0FE'],
};

/**
 * Yumuşak fade/gradyen ve Liquid Glass arka plan katmanı.
 * Web'de CSS radial/linear-gradient, iOS/Android'de ise donanım hızlandırmalı LinearGradient kullanır.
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

  if (variant === 'card') {
    const colors = (isDark ? NATIVE_DARK_CARDS : NATIVE_LIGHT_CARDS)[accent];
    return (
      <LinearGradient
        pointerEvents="none"
        colors={colors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    );
  }

  const colors = (isDark ? NATIVE_DARK_VARIANTS : NATIVE_LIGHT_VARIANTS)[variant];
  return (
    <LinearGradient
      pointerEvents="none"
      colors={colors}
      locations={variant === 'hero' ? [0, 0.42, 0.78, 1] : [0, 0.56, 1]}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={StyleSheet.absoluteFill}
    />
  );
}
