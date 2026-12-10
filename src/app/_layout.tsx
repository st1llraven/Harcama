import '../global.css';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, useAppTheme } from '../theme/styles';
import { ThemeMode } from '../types/budget';

function AdaptiveStatusBar() {
  const { isDark } = useAppTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
}

export default function RootLayout() {
  const [themeMode, setThemeMode] = useState<ThemeMode>('dark');

  return (
    <SafeAreaProvider>
      <ThemeProvider mode={themeMode} onChangeMode={setThemeMode}>
        <AdaptiveStatusBar />
        <Stack screenOptions={{ headerShown: false }} />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
