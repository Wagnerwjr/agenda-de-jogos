import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { FollowKind, Match } from '@/api/types';
import { FollowButton, NotifySwitchRow } from '@/components/follow-controls';
import { MatchCard } from '@/components/match-card';
import { SectionTitle } from '@/components/screen';
import { OfflineBanner } from '@/components/states';
import { TeamLogo } from '@/components/team-logo';
import { Spacing } from '@/constants/theme';
import { useFollowActions } from '@/hooks/queries';
import { useTheme } from '@/hooks/use-theme';

interface Props {
  kind: FollowKind;
  item: { id: number; name: string; logoUrl: string | null; followed: boolean; notifications: boolean };
  subtitle?: ReactNode;
  upcoming: Match[];
  recent: Match[];
  refreshing: boolean;
  onRefresh: () => void;
}

/** Página de uma liga ou time: cabeçalho, seguir, notificações, próximos jogos e resultados. */
export function EntityDetail({ kind, item, subtitle, upcoming, recent, refreshing, onRefresh }: Props) {
  const theme = useTheme();
  const actions = useFollowActions();
  const what = kind === 'leagues' ? 'desta liga' : 'deste time';

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[theme.accent]} />}>
      <OfflineBanner />
      <View style={styles.header}>
        <TeamLogo uri={item.logoUrl} name={item.name} size={72} />
        <Text style={[styles.name, { color: theme.text }]} accessibilityRole="header">
          {item.name}
        </Text>
        {subtitle ? <Text style={{ color: theme.textSecondary, textAlign: 'center' }}>{subtitle}</Text> : null}
        <FollowButton followed={item.followed} name={item.name} onPress={() => actions.toggleFollow(kind, item)} />
      </View>

      {item.followed ? (
        <NotifySwitchRow
          enabled={item.notifications}
          onChange={(v) => actions.setNotifications(kind, item, v)}
          description={
            item.notifications
              ? `Você receberá avisos antes dos jogos ${what} e o resultado ao final.`
              : `Ative para receber avisos dos jogos ${what}.`
          }
        />
      ) : (
        <Text style={[styles.hint, { color: theme.textSecondary }]}>
          Siga para destacar os jogos {what} e poder ativar notificações.
        </Text>
      )}

      <SectionTitle>Próximos jogos</SectionTitle>
      {upcoming.length === 0 ? (
        <Text style={{ color: theme.textSecondary }}>Nenhuma partida agendada nos próximos dias.</Text>
      ) : (
        <View style={styles.list}>
          {upcoming.map((m) => (
            <MatchCard key={m.id} match={m} showDate hideLeague={kind === 'leagues'} />
          ))}
        </View>
      )}

      <SectionTitle>Resultados recentes</SectionTitle>
      {recent.length === 0 ? (
        <Text style={{ color: theme.textSecondary }}>Nenhum resultado recente.</Text>
      ) : (
        <View style={styles.list}>
          {recent.map((m) => (
            <MatchCard key={m.id} match={m} showDate hideLeague={kind === 'leagues'} />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, paddingBottom: Spacing.six },
  header: { alignItems: 'center', gap: Spacing.two, marginBottom: Spacing.three },
  name: { fontSize: 24, fontWeight: '800', textAlign: 'center' },
  hint: { textAlign: 'center', fontSize: 14 },
  list: { gap: Spacing.two },
});
