import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { useAppTheme } from '../theme/styles';

interface CheckToggleProps {
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  variant?: 'circle' | 'pill';
  tone?: 'green' | 'primary';
  accessibilityLabel?: string;
}

/**
 * Sade, okunabilir ve dokunma tepkili özel işaretleme (tik) bileşeni.
 * Native Switch yerine daha zarif bir görsel kontrol sağlar.
 */
export default function CheckToggle({
  value,
  onValueChange,
  disabled = false,
  variant = 'circle',
  tone = 'primary',
  accessibilityLabel,
}: CheckToggleProps) {
  const { colors, isDark } = useAppTheme();
  const activeColor = tone === 'green' ? colors.green : colors.primary;
  const inactiveTrack = isDark
    ? 'rgba(255, 255, 255, 0.18)'
    : 'rgba(15, 23, 42, 0.16)';
  const inactiveRing = isDark
    ? 'rgba(255, 255, 255, 0.32)'
    : 'rgba(15, 23, 42, 0.28)';

  if (variant === 'pill') {
    return (
      <Pressable
        onPress={() => !disabled && onValueChange(!value)}
        disabled={disabled}
        accessibilityRole="switch"
        accessibilityState={{ checked: value, disabled }}
        accessibilityLabel={accessibilityLabel}
        hitSlop={6}
        style={({ pressed }) => [
          styles.pillTrack,
          {
            backgroundColor: value ? activeColor : inactiveTrack,
            opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
          },
        ]}
      >
        <View
          style={[
            styles.pillThumb,
            {
              transform: [{ translateX: value ? 16 : 0 }],
            },
          ]}
        >
          {value ? (
            <Ionicons name="checkmark" size={11} color={activeColor} />
          ) : null}
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={() => !disabled && onValueChange(!value)}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      style={({ pressed }) => [
        styles.circleBox,
        {
          backgroundColor: value ? activeColor : 'transparent',
          borderColor: value ? activeColor : inactiveRing,
          borderWidth: value ? 0 : 1.5,
          opacity: disabled ? 0.4 : pressed ? 0.78 : 1,
          transform: [{ scale: pressed ? 0.92 : 1 }],
        },
      ]}
    >
      {value ? (
        <Ionicons name="checkmark" size={14} color="#FFFFFF" />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  circleBox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillTrack: {
    width: 40,
    height: 24,
    borderRadius: 12,
    padding: 2,
    justifyContent: 'center',
  },
  pillThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
});
