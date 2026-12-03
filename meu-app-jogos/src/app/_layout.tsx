import NetInfo from '@react-native-community/netinfo';
import { focusManager, onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState, useColorScheme, View } from 'react-native';

import { ErrorState } from '@/components/states';
import { Colors } from '@/constants/theme';
import { syncPushRegistration } from '@/lib/push';
import { SessionProvider, useSession } from '@/lib/session';

SplashScreen.preventAutoHideAsync();

// React Query entende quando o app está online/em primeiro plano (refaz buscas ao voltar).
onlineManager.setEventListener((setOnline) => NetInfo.addEventListener((s) => setOnline(s.isConnected !== false)));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 2 } },
});

export default function RootLayout() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'));
    return () => sub.remove();
  }, []);

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: { ...base.colors, background: colors.background, card: colors.surface, primary: colors.accent, border: colors.border },
  };

  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <ThemeProvider value={navTheme}>
          <SessionGate>
            <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal', headerShadowVisible: false }}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="match/[id]" options={{ title: 'Partida' }} />
              <Stack.Screen name="league/[id]" options={{ title: 'Liga' }} />
              <Stack.Screen name="team/[id]" options={{ title: 'Time' }} />
            </Stack>
            <PushIntegration />
          </SessionGate>
        </ThemeProvider>
      </SessionProvider>
    </QueryClientProvider>
  );
}

/** Mantém a splash até a sessão estar pronta; em caso de falha, oferece tentar de novo. */
function SessionGate({ children }: { children: React.ReactNode }) {
  const { status, retry } = useSession();
  const scheme = useColorScheme();

  useEffect(() => {
    if (status !== 'loading') SplashScreen.hideAsync();
  }, [status]);

  if (status === 'loading') return null;
  if (status === 'error') {
    return (
      <View style={{ flex: 1, backgroundColor: Colors[scheme === 'dark' ? 'dark' : 'light'].background }}>
        <ErrorState error={new Error('session')} onRetry={retry} />
      </View>
    );
  }
  return <>{children}</>;
}

/** Registro do token push e abertura da partida ao tocar numa notificação. */
function PushIntegration() {
  useEffect(() => {
    syncPushRegistration().catch(() => {});
    const appState = AppState.addEventListener('change', (s) => {
      if (s === 'active') syncPushRegistration().catch(() => {});
    });

    const openFrom = (response: Notifications.NotificationResponse | null) => {
      const matchId = response?.notification.request.content.data?.matchId;
      if (matchId != null) {
        router.push({ pathname: '/match/[id]', params: { id: String(matchId) } });
        Notifications.clearLastNotificationResponse();
      }
    };
    // App aberto a partir de uma notificação (estava fechado).
    openFrom(Notifications.getLastNotificationResponse());
    // Notificação tocada com o app em segundo plano.
    const tap = Notifications.addNotificationResponseReceivedListener(openFrom);

    return () => {
      appState.remove();
      tap.remove();
    };
  }, []);
  return null;
}
