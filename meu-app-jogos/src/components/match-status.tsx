import { StyleSheet, Text, View } from 'react-native';

import type { Match } from '@/api/types';
import { Radius } from '@/constants/theme';
import { formatTime } from '@/lib/dates';
import { useTheme } from '@/hooks/use-theme';

const LABELS: Record<string, string> = {
  finished: 'Encerrado',
  postponed: 'Adiado',
  cancelled: 'Cancelado',
  suspended: 'Interrompido',
  abandoned: 'Abandonado',
};

export function statusText(m: Match): string {
  if (m.status === 'live') {
    if (m.statusDetail === 'HT') return 'Intervalo';
    if (m.statusDetail === 'P') return 'Pênaltis';
    return m.elapsed != null ? `${m.elapsed}'` : 'Ao vivo';
  }
  if (m.status === 'scheduled') return m.timeTbd ? 'A definir' : formatTime(m.startsAt);
  if (m.status === 'finished' && m.statusDetail === 'AET') return 'Fim (prorr.)';
  if (m.status === 'finished' && m.statusDetail === 'PEN') return 'Fim (pên.)';
  return LABELS[m.status] ?? m.status;
}

/** Selo de status: horário, ao vivo (vermelho), encerrado, adiado... */
export function MatchStatusBadge({ match, large = false }: { match: Match; large?: boolean }) {
  const theme = useTheme();
  const text = statusText(match);
  const fontSize = large ? 15 : 13;

  if (match.status === 'live') {
    return (
      <View style={[styles.pill, { backgroundColor: theme.liveSoft }]} accessibilityLabel={`Ao vivo, ${text}`}>
        <View style={[styles.dot, { backgroundColor: theme.live }]} />
        <Text style={{ color: theme.live, fontWeight: '700', fontSize }}>{text}</Text>
      </View>
    );
  }
  if (match.status === 'scheduled') {
    return <Text style={{ color: theme.text, fontWeight: '700', fontSize: large ? 17 : 15 }}>{text}</Text>;
  }
  const problem = match.status !== 'finished';
  return (
    <Text
      style={{
        color: problem ? theme.warning : theme.textSecondary,
        fontWeight: '600',
        fontSize: fontSize - 1,
        textDecorationLine: match.status === 'cancelled' ? 'line-through' : 'none',
      }}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
