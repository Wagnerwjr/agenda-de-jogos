import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { FollowKind } from '@/api/types';
import { FollowButton, NotifyBell } from '@/components/follow-controls';
import { TeamLogo } from '@/components/team-logo';
import { Radius, Spacing } from '@/constants/theme';
import { useFollowActions } from '@/hooks/queries';
import { useTheme } from '@/hooks/use-theme';

interface Item {
  id: number;
  name: string;
  logoUrl: string | null;
  followed: boolean;
  notifications: boolean;
}

/** Linha de liga ou time: logo, nome, detalhe, botão seguir e (se seguido) o sino de notificações. */
export function EntityRow({ kind, item, subtitle }: { kind: FollowKind; item: Item; subtitle?: string | null }) {
  const theme = useTheme();
  const actions = useFollowActions();
  const href = kind === 'leagues' ? ('/league/[id]' as const) : ('/team/[id]' as const);

  return (
    <View style={[styles.row, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Pressable
        style={styles.main}
        onPress={() => router.push({ pathname: href, params: { id: String(item.id) } })}
        accessibilityRole="button"
        accessibilityLabel={`${item.name}${subtitle ? `, ${subtitle}` : ''}${item.followed ? ', seguindo' : ''}`}>
        <TeamLogo uri={item.logoUrl} name={item.name} size={36} />
        <View style={styles.texts}>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
            {item.name}
          </Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: theme.textSecondary }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {item.followed && (
        <NotifyBell
          enabled={item.notifications}
          name={item.name}
          onPress={() => actions.setNotifications(kind, item, !item.notifications)}
        />
      )}
      <FollowButton compact followed={item.followed} name={item.name} onPress={() => actions.toggleFollow(kind, item)} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three - 4,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, minHeight: 44 },
  texts: { flex: 1 },
  name: { fontSize: 16, fontWeight: '600' },
  subtitle: { fontSize: 13 },
});
