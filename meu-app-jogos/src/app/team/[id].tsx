import { Stack, useLocalSearchParams } from 'expo-router';

import { EntityDetail } from '@/components/entity-detail';
import { ErrorState, LoadingState } from '@/components/states';
import { useTeam } from '@/hooks/queries';

export default function TeamScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useTeam(Number(id));

  if (query.isPending) return <LoadingState />;
  if (!query.data) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;

  const { team, upcoming, recent } = query.data;
  return (
    <>
      <Stack.Screen options={{ title: team.name }} />
      <EntityDetail
        kind="teams"
        item={team}
        subtitle={team.leagues.map((l) => l.name).join(' · ') || team.country}
        upcoming={upcoming}
        recent={recent}
        refreshing={query.isRefetching}
        onRefresh={() => query.refetch()}
      />
    </>
  );
}
