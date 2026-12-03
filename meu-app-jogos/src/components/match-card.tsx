import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Match, TeamRef } from '@/api/types';
import { Icon } from '@/components/icon';
import { MatchStatusBadge, statusText } from '@/components/match-status';
import { TeamLogo } from '@/components/team-logo';
import { Radius, Spacing } from '@/constants/theme';
import { dayDiff, formatTime, relativeDayLabel } from '@/lib/dates';
import { useTheme } from '@/hooks/use-theme';

interface Props {
  match: Match;
  /** Mostrar a data (em listas de vários dias: páginas de liga e time). */
  showDate?: boolean;
  /** Esconder o nome da liga (na página da própria liga). */
  hideLeague?: boolean;
}

export function MatchCard({ match, showDate = false, hideLeague = false }: Props) {
  const theme = useTheme();
  const followed = match.home.followed || match.away.followed || match.leagueFollowed;
  const isToday = dayDiff(match.startsAt) === 0;
  const showScore = match.score != null && (match.status === 'live' || match.status === 'finished');
  const winner =
    match.status === 'finished' && match.score
      ? match.score.home > match.score.away ||
        (match.score.home === match.score.away && (match.score.homePenalties ?? 0) > (match.score.awayPenalties ?? 0))
        ? 'home'
        : match.score.home < match.score.away ||
            (match.score.home === match.score.away &&
              (match.score.homePenalties ?? 0) < (match.score.awayPenalties ?? 0))
          ? 'away'
          : null
      : null;

  const a11y = [
    `${match.home.name} contra ${match.away.name}`,
    match.league.name,
    showDate ? relativeDayLabel(new Date(match.startsAt)) : '',
    match.status === 'scheduled' ? `às ${statusText(match)}` : statusText(match),
    showScore ? `placar ${match.score!.home} a ${match.score!.away}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/match/[id]', params: { id: String(match.id) } })}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? theme.backgroundElement : theme.surface,
          borderColor: theme.border,
          borderLeftColor: followed ? theme.accent : theme.border,
          borderLeftWidth: followed ? 4 : 1,
        },
      ]}>
      <View style={styles.left}>
        {showDate && (
          <Text
            style={[
              styles.day,
              isToday
                ? { color: theme.accentText, backgroundColor: theme.accent }
                : { color: theme.textSecondary, backgroundColor: theme.backgroundElement },
            ]}>
            {relativeDayLabel(new Date(match.startsAt))}
          </Text>
        )}
        <MatchStatusBadge match={match} />
        {match.status !== 'scheduled' && match.status !== 'live' && !match.timeTbd && (
          <Text style={[styles.smallTime, { color: theme.textSecondary }]}>{formatTime(match.startsAt)}</Text>
        )}
      </View>

      <View style={styles.middle}>
        {!hideLeague && (
          <Text style={[styles.league, { color: theme.textSecondary }]} numberOfLines={1}>
            {match.league.name}
            {match.round ? ` · ${match.round}` : ''}
          </Text>
        )}
        <TeamRow team={match.home} score={showScore ? match.score!.home : null} bold={winner === 'home'} dim={winner === 'away'} />
        <TeamRow team={match.away} score={showScore ? match.score!.away : null} bold={winner === 'away'} dim={winner === 'home'} />
        {match.score?.homePenalties != null && match.score.awayPenalties != null && (
          <Text style={[styles.league, { color: theme.textSecondary }]}>
            Pênaltis: {match.score.homePenalties} x {match.score.awayPenalties}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

function TeamRow({ team, score, bold, dim }: { team: TeamRef; score: number | null; bold: boolean; dim: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.teamRow}>
      <TeamLogo uri={team.logoUrl} name={team.name} size={22} />
      <Text
        style={[styles.teamName, { color: dim ? theme.textSecondary : theme.text, fontWeight: bold ? '700' : '500' }]}
        numberOfLines={1}>
        {team.name}
      </Text>
      {team.followed && <Icon name="star" size={14} color={theme.accent} />}
      {score != null && (
        <Text style={[styles.score, { color: dim ? theme.textSecondary : theme.text }]}>{score}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingVertical: Spacing.three - 4,
    paddingRight: Spacing.three,
    paddingLeft: Spacing.two,
    gap: Spacing.two,
    minHeight: 76,
  },
  left: { width: 76, alignItems: 'center', justifyContent: 'center', gap: 4 },
  day: { fontSize: 11, fontWeight: '700', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.sm, overflow: 'hidden' },
  smallTime: { fontSize: 11 },
  middle: { flex: 1, gap: 6, justifyContent: 'center' },
  league: { fontSize: 12 },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  teamName: { flex: 1, fontSize: 15 },
  score: { fontSize: 17, fontWeight: '700', minWidth: 20, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
