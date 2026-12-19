import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';

import { AppButton } from '@/components/common/AppButton';
import { AppText } from '@/components/common/AppText';
import { EngineHost } from '@/components/engine/EngineHost';
import { installFeedback, preloadSounds } from '@/features/feedback/feedback';
import { useTheme } from '@/lib/theme/theme';
import { spacing } from '@/lib/theme/tokens';

// Keep the native splash visible until the first frame with persisted
// settings (theme, onboarding) is ready. MMKV hydrates synchronously.
SplashScreen.preventAutoHideAsync().catch(() => undefined);
SplashScreen.setOptions({ duration: 200, fade: true });

export default function RootLayout() {
  const { colors, scheme } = useTheme();

  useEffect(() => {
    SplashScreen.hide();
  }, []);

  // Sounds and haptics for every board (respecting the feedback settings).
  useEffect(() => {
    preloadSounds();
    return installFeedback();
  }, []);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined);
  }, [colors.background]);

  return (
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaProvider>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShown: false,
            animation: 'slide_from_right',
            contentStyle: { backgroundColor: colors.background },
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        </Stack>
        <EngineHost />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** Route-level error boundary used by Expo Router for any screen that throws. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.fill, styles.error, { backgroundColor: colors.background }]}>
      <AppText variant="title" align="center">
        Something went wrong
      </AppText>
      <AppText tone="muted" align="center">
        {error.message}
      </AppText>
      <AppButton label="Try again" onPress={() => void retry()} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  error: { alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.md },
});
