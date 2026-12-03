import { Stack, useLocalSearchParams } from 'expo-router';

import { EntityDetail } from '@/components/entity-detail';
import { ErrorState, LoadingState } from '@/components/states';
import { useLeague } from '@/hooks/queries';

export default function LeagueScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useLeague(Number(id));

  if (query.isPending) return <LoadingState />;
  if (!query.data) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;

  const { league, upcoming, recent } = query.data;
  return (
    <>
      <Stack.Screen options={{ title: league.name }} />
      <EntityDetail
        kind="leagues"
        item={league}
        subtitle={[league.country, league.season ? `Temporada ${league.season}` : null].filter(Boolean).join(' · ')}
        upcoming={upcoming}
        recent={recent}
        refreshing={query.isRefetching}
        onRefresh={() => query.refetch()}
      />
    </>
  );
}
