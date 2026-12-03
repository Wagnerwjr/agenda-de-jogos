import { useDeferredValue, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { EntityRow } from '@/components/entity-row';
import { SearchInput, TabScreen } from '@/components/screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
import { useLeagues, useTeams } from '@/hooks/queries';
import { useTheme } from '@/hooks/use-theme';

export default function TeamsScreen() {
  const theme = useTheme();
  const [search, setSearch] = useState('');
  const [leagueId, setLeagueId] = useState<number | undefined>();
  const deferred = useDeferredValue(search.trim());
  const query = useTeams(deferred, leagueId);
  const leagues = useLeagues('');

  return (
    <TabScreen title="Times">
      <SearchInput value={search} onChangeText={setSearch} placeholder="Buscar time" />

      {/* Filtro por liga */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filtersScroll}
        contentContainerStyle={styles.filters}>
        {[{ id: undefined, name: 'Todas' }, ...(leagues.data ?? [])].map((l) => {
          const active = leagueId === l.id;
          return (
            <Pressable
              key={l.id ?? 'all'}
              onPress={() => setLeagueId(l.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[
                styles.filter,
                {
                  backgroundColor: active ? theme.text : theme.surface,
                  borderColor: active ? theme.text : theme.border,
                },
              ]}>
              <Text style={{ color: active ? theme.background : theme.text, fontWeight: '600', fontSize: 13 }}>
                {l.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {query.isPending ? (
        <LoadingState />
      ) : query.isError && !query.data ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <FlatList
          data={query.data}
          keyExtractor={(t) => String(t.id)}
          renderItem={({ item }) => (
            <EntityRow kind="teams" item={item} subtitle={item.leagues.map((l) => l.name).join(', ') || item.country} />
          )}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} colors={[theme.accent]} />
          }
          ListEmptyComponent={
            <EmptyState icon="search" title="Nenhum time encontrado" message="Tente outro nome ou outra liga." />
          }
        />
      )}
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  filtersScroll: { flexGrow: 0, flexShrink: 0 },
  filters: { paddingHorizontal: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.two + 2, alignItems: 'flex-start' },
  filter: {
    paddingHorizontal: Spacing.three - 2,
    height: 36,
    justifyContent: 'center',
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  list: { paddingHorizontal: Spacing.three, paddingBottom: BottomTabInset + Spacing.four, flexGrow: 1 },
});
