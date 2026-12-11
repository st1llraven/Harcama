import { LinearGradient } from 'expo-linear-gradient';
import { Platform, StyleSheet, View, ViewStyle } from 'react-native';
import { useAppTheme } from '../theme/styles';

/**
 * Tüm ekranın arkasında yer alan çok katmanlı Aurora / Mesh arka planı.
 * Glassmorphism kartların ve yüzen barların arkasında derinlik ve renk süzülmesi sağlar.
 */
export default function AppBackdrop() {
  const { isDark } = useAppTheme();

  if (Platform.OS === 'web') {
    const webBg = isDark
      ? [
          'radial-gradient(ellipse 72% 48% at 14% 12%, rgba(37, 99, 235, 0.22) 0%, transparent 65%)',
          'radial-gradient(ellipse 64% 44% at 88% 24%, rgba(99, 102, 241, 0.16) 0%, transparent 64%)',
          'radial-gradient(ellipse 75% 50% at 50% 82%, rgba(14, 165, 233, 0.14) 0%, transparent 68%)',
          'linear-gradient(180deg, #050811 0%, #070C1A 52%, #050914 100%)',
        ].join(', ')
      : [
          'radial-gradient(ellipse 74% 50% at 12% 10%, rgba(59, 130, 246, 0.16) 0%, transparent 64%)',
          'radial-gradient(ellipse 65% 45% at 88% 26%, rgba(129, 140, 248, 0.14) 0%, transparent 64%)',
          'radial-gradient(ellipse 78% 52% at 52% 84%, rgba(56, 189, 248, 0.14) 0%, transparent 68%)',
          'linear-gradient(180deg, #F3F6FC 0%, #EEF3FB 52%, #F6F8FC 100%)',
        ].join(', ');

    const webStyle = {
      backgroundImage: webBg,
    } as unknown as ViewStyle;

    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, webStyle]} />;
  }

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={
          isDark
            ? ['#050811', '#070E20', '#0A1633', '#060A15']
            : ['#F4F7FD', '#EAF1FC', '#E4EDFC', '#F3F6FB']
        }
        locations={[0, 0.35, 0.72, 1]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={
          isDark
            ? ['rgba(37, 99, 235, 0.18)', 'transparent']
            : ['rgba(59, 130, 246, 0.14)', 'transparent']
        }
        start={{ x: 0, y: 0 }}
        end={{ x: 0.85, y: 0.55 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={
          isDark
            ? ['transparent', 'rgba(56, 189, 248, 0.10)', 'rgba(99, 102, 241, 0.12)']
            : ['transparent', 'rgba(56, 189, 248, 0.08)', 'rgba(129, 140, 248, 0.11)']
        }
        start={{ x: 0.2, y: 0.35 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}
