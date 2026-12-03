import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { Icon } from '@/components/icon';
import { MinTouch, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Botão Seguir / Seguindo, com estados visuais distintos. */
export function FollowButton({
  followed,
  onPress,
  name,
  loading = false,
  compact = false,
}: {
  followed: boolean;
  onPress: () => void;
  name: string;
  loading?: boolean;
  compact?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
      accessibilityState={{ selected: followed, busy: loading }}
      accessibilityLabel={followed ? `Deixar de seguir ${name}` : `Seguir ${name}`}
      hitSlop={8}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        followed
          ? { backgroundColor: theme.accentSoft, borderColor: theme.accent }
          : { backgroundColor: theme.accent, borderColor: theme.accent },
        pressed && { opacity: 0.75 },
      ]}>
      {loading ? (
        <ActivityIndicator size="small" color={followed ? theme.accent : theme.accentText} />
      ) : (
        <Text style={[styles.label, { color: followed ? theme.accent : theme.accentText }]}>
          {followed ? 'Seguindo' : 'Seguir'}
        </Text>
      )}
    </Pressable>
  );
}

/** Sino para ativar/desativar notificações de um item (só aparece para itens seguidos). */
export function NotifyBell({ enabled, onPress, name }: { enabled: boolean; onPress: () => void; name: string }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityState={{ checked: enabled }}
      accessibilityLabel={`Notificações de ${name}`}
      hitSlop={6}
      style={({ pressed }) => [
        styles.bell,
        { backgroundColor: enabled ? theme.accentSoft : theme.backgroundElement },
        pressed && { opacity: 0.7 },
      ]}>
      <Icon name={enabled ? 'bell' : 'bellOff'} size={20} color={enabled ? theme.accent : theme.textSecondary} />
    </Pressable>
  );
}

/** Linha com chave de notificações (telas de detalhe). */
export function NotifySwitchRow({
  enabled,
  onChange,
  description,
}: {
  enabled: boolean;
  onChange: (value: boolean) => void;
  description: string;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.switchRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Icon name={enabled ? 'bell' : 'bellOff'} size={22} color={enabled ? theme.accent : theme.textSecondary} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontSize: 15, fontWeight: '600' }}>Notificações</Text>
        <Text style={{ color: theme.textSecondary, fontSize: 13 }}>{description}</Text>
      </View>
      <Switch
        value={enabled}
        onValueChange={onChange}
        trackColor={{ true: theme.accent, false: theme.backgroundSelected }}
        thumbColor="#FFFFFF"
        accessibilityLabel="Notificações"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: MinTouch - 6,
    minWidth: 104,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compact: { minWidth: 92, minHeight: 34, paddingHorizontal: Spacing.two + 4 },
  label: { fontWeight: '700', fontSize: 14 },
  bell: { width: MinTouch - 4, height: MinTouch - 4, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
});
