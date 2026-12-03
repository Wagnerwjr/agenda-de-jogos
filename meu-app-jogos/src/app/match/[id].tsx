import { router, Stack, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { TeamRef } from '@/api/types';
import { Icon, type IconName } from '@/components/icon';
import { MatchStatusBadge } from '@/components/match-status';
import { SectionTitle } from '@/components/screen';
import { ErrorState, LoadingState, OfflineBanner } from '@/components/states';
import { TeamLogo } from '@/components/team-logo';
import { MinTouch, Radius, Spacing } from '@/constants/theme';
import { useMatch } from '@/hooks/queries';
import { useTheme } from '@/hooks/use-theme';
import { formatLongDate, formatTime, relativeDayLabel } from '@/lib/dates';

export default function MatchScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useMatch(Number(id));

  if (query.isPending) return <LoadingState />;
  if (!query.data) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;

  const m = query.data;
  const showScore = m.score != null && (m.status === 'live' || m.status === 'finished');
  const date = capitalize(formatLongDate(m.startsAt));

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} colors={[theme.accent]} />
      }>
      <Stack.Screen options={{ title: `${m.home.name} x ${m.away.name}` }} />
      <OfflineBanner />

      <View style={[styles.board, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Pressable
          onPress={() => router.push({ pathname: '/league/[id]', params: { id: String(m.league.id) } })}
          accessibilityRole="link"
          style={styles.leagueLink}>
          <Text style={{ color: theme.textSecondary, fontWeight: '600' }}>
            {m.league.name}
            {m.round ? ` · ${m.round}` : ''}
          </Text>
        </Pressable>

        <View style={styles.teams}>
          <TeamColumn team={m.home} label="Mandante" />
          <View style={styles.center}>
            {showScore ? (
              <Text
                style={[styles.score, { color: theme.text }]}
                accessibilityLabel={`Placar: ${m.score!.home} a ${m.score!.away}`}>
                {m.score!.home} – {m.score!.away}
              </Text>
            ) : (
              <Text style={[styles.vs, { color: theme.textSecondary }]}>x</Text>
            )}
            <MatchStatusBadge match={m} large />
            {m.score?.homePenalties != null && m.score.awayPenalties != null && (
              <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                Pênaltis {m.score.homePenalties} – {m.score.awayPenalties}
              </Text>
            )}
          </View>
          <TeamColumn team={m.away} label="Visitante" />
        </View>
      </View>

      <SectionTitle>Informações</SectionTitle>
      <View style={[styles.info, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <InfoRow icon="calendar" label="Data">
          {relativeDayLabel(new Date(m.startsAt)) === date ? date : `${relativeDayLabel(new Date(m.startsAt))} · ${date}`}
        </InfoRow>
        <InfoRow icon="soccer" label="Horário">
          {m.timeTbd ? 'A definir' : `${formatTime(m.startsAt)} (horário local)`}
        </InfoRow>
        <InfoRow icon="trophy" label="Competição">
          {m.league.name}
        </InfoRow>
        {m.venue || m.city ? (
          <InfoRow icon="location" label="Local">
            {[m.venue, m.city].filter(Boolean).join(', ')}
          </InfoRow>
        ) : null}
      </View>

      <SectionTitle>Atalhos</SectionTitle>
      <View style={styles.shortcuts}>
        <Shortcut label={m.league.name} onPress={() => router.push({ pathname: '/league/[id]', params: { id: String(m.league.id) } })} />
        <Shortcut label={m.home.name} onPress={() => router.push({ pathname: '/team/[id]', params: { id: String(m.home.id) } })} />
        <Shortcut label={m.away.name} onPress={() => router.push({ pathname: '/team/[id]', params: { id: String(m.away.id) } })} />
      </View>
    </ScrollView>
  );
}

function TeamColumn({ team, label }: { team: TeamRef; label: string }) {
  const theme = useTheme();
  return (
    <Pressable
      style={styles.teamCol}
      onPress={() => router.push({ pathname: '/team/[id]', params: { id: String(team.id) } })}
      accessibilityRole="link"
      accessibilityLabel={`${label}: ${team.name}${team.followed ? ', seguindo' : ''}`}>
      <TeamLogo uri={team.logoUrl} name={team.name} size={56} />
      <Text style={[styles.teamName, { color: theme.text }]} numberOfLines={2}>
        {team.name}
      </Text>
      {team.followed && <Icon name="star" size={14} color={theme.accent} />}
    </Pressable>
  );
}

function InfoRow({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.infoRow}>
      <Icon name={icon} size={20} color={theme.textSecondary} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.textSecondary, fontSize: 12 }}>{label}</Text>
        <Text style={{ color: theme.text, fontSize: 15 }}>{children}</Text>
      </View>
    </View>
  );
}

function Shortcut({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      style={({ pressed }) => [
        styles.shortcut,
        { backgroundColor: pressed ? theme.backgroundElement : theme.surface, borderColor: theme.border },
      ]}>
      <Text style={{ color: theme.text, flex: 1, fontWeight: '600' }} numberOfLines={1}>
        {label}
      </Text>
      <Icon name="chevron" size={20} color={theme.textSecondary} />
    </Pressable>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const styles = StyleSheet.create({
  content: { padding: Spacing.three, paddingBottom: Spacing.six },
  board: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.three },
  leagueLink: { alignSelf: 'center', minHeight: 32, justifyContent: 'center' },
  teams: { flexDirection: 'row', alignItems: 'flex-start' },
  teamCol: { flex: 1, alignItems: 'center', gap: Spacing.two },
  teamName: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  center: { width: 110, alignItems: 'center', justifyContent: 'center', gap: Spacing.two, minHeight: 80 },
  score: { fontSize: 36, fontWeight: '800', fontVariant: ['tabular-nums'] },
  vs: { fontSize: 24, fontWeight: '600' },
  info: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.three, gap: Spacing.three },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  shortcuts: { gap: Spacing.two },
  shortcut: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: MinTouch + 4,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
});
