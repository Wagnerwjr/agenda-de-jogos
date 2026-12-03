import { useNetInfo } from '@react-native-community/netinfo';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Icon, type IconName } from '@/components/icon';
import { MinTouch, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function LoadingState({ label = 'Carregando…' }: { label?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.center} accessibilityLiveRegion="polite">
      <ActivityIndicator size="large" color={theme.accent} />
      <Text style={[styles.message, { color: theme.textSecondary }]}>{label}</Text>
    </View>
  );
}

function Message({ icon, title, message, action }: { icon: IconName; title: string; message?: string; action?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.center}>
      <Icon name={icon} size={40} color={theme.textSecondary} />
      <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
      {message ? <Text style={[styles.message, { color: theme.textSecondary }]}>{message}</Text> : null}
      {action}
    </View>
  );
}

export function EmptyState({ icon = 'calendar', title, message }: { icon?: IconName; title: string; message?: string }) {
  return <Message icon={icon} title={title} message={message} />;
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const theme = useTheme();
  const network = error instanceof ApiError && error.isNetwork;
  return (
    <Message
      icon={network ? 'offline' : 'error'}
      title={network ? 'Sem conexão' : 'Algo deu errado'}
      message={
        network
          ? 'Não foi possível falar com o servidor. Verifique sua internet e tente novamente.'
          : 'Não conseguimos carregar as informações agora.'
      }
      action={
        onRetry ? (
          <Pressable
            onPress={onRetry}
            accessibilityRole="button"
            style={({ pressed }) => [styles.retry, { backgroundColor: theme.accent, opacity: pressed ? 0.8 : 1 }]}>
            <Text style={{ color: theme.accentText, fontWeight: '700' }}>Tentar novamente</Text>
          </Pressable>
        ) : null
      }
    />
  );
}

/** Faixa exibida quando o aparelho está sem internet. */
export function OfflineBanner() {
  const theme = useTheme();
  const net = useNetInfo();
  if (net.isConnected !== false) return null;
  return (
    <View style={[styles.banner, { backgroundColor: theme.warningSoft }]} accessibilityRole="alert">
      <Icon name="offline" size={16} color={theme.warning} />
      <Text style={{ color: theme.warning, fontWeight: '600', fontSize: 13 }}>Você está offline</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.five, gap: Spacing.two, minHeight: 260 },
  title: { fontSize: 17, fontWeight: '700', textAlign: 'center', marginTop: Spacing.two },
  message: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  retry: {
    marginTop: Spacing.three,
    minHeight: MinTouch,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
});
