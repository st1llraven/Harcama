import { ReactNode, useEffect, useRef } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme/styles';

interface AppModalProps {
  visible: boolean;
  onClose?: () => void;
  keyboardAvoid?: boolean;
  children: ReactNode;
}

/**
 * Sabit arka plan karartısı (fade) üzerinde içerik kartını kaydırarak açan modal.
 * Mobil alt güvenli alan (safe area) ve Açık/Koyu tema ile tam uyumludur.
 */
export default function AppModal({
  visible,
  onClose,
  keyboardAvoid = true,
  children,
}: AppModalProps) {
  const { sharedStyles, isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(36)).current;

  useEffect(() => {
    if (visible) {
      translateY.setValue(36);
      Animated.spring(translateY, {
        toValue: 0,
        damping: 22,
        stiffness: 240,
        mass: 0.8,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, translateY]);

  const sheet = (
    <Animated.View
      style={[
        sharedStyles.modalSheet,
        {
          paddingBottom: Math.max(22, insets.bottom + 12),
          transform: [{ translateY }],
        },
      ]}
    >
      <Animated.View
        style={[
          handleStyles.handle,
          {
            backgroundColor: isDark
              ? 'rgba(255, 255, 255, 0.22)'
              : 'rgba(15, 23, 42, 0.16)',
          },
        ]}
      />
      {children}
    </Animated.View>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {keyboardAvoid ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={sharedStyles.modalOverlay}
        >
          {onClose ? (
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={onClose}
              accessibilityLabel="Modalı kapat"
            />
          ) : null}
          {sheet}
        </KeyboardAvoidingView>
      ) : (
        <Animated.View style={sharedStyles.modalOverlay}>
          {onClose ? (
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={onClose}
              accessibilityLabel="Modalı kapat"
            />
          ) : null}
          {sheet}
        </Animated.View>
      )}
    </Modal>
  );
}

const handleStyles = StyleSheet.create({
  handle: {
    width: 40,
    height: 4,
    borderRadius: 999,
    alignSelf: 'center',
    marginBottom: 14,
  },
});
