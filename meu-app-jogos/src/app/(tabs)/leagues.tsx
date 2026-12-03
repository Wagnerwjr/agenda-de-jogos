import { useDeferredValue, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { EntityRow } from '@/components/entity-row';
import { SearchInput, TabScreen } from '@/components/screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useLeagues } from '@/hooks/queries';
import { useTheme } from '@/hooks/use-theme';

export default function LeaguesScreen() {
  const theme = useTheme();
  const [search, setSearch] = useState('');
  const deferred = useDeferredValue(search.trim());
  const query = useLeagues(deferred);

  return (
    <TabScreen title="Ligas" subtitle="Futebol masculino">
      <SearchInput value={search} onChangeText={setSearch} placeholder="Buscar liga ou campeonato" />
      {query.isPending ? (
        <LoadingState />
      ) : query.isError && !query.data ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <FlatList
          data={query.data}
          keyExtractor={(l) => String(l.id)}
          renderItem={({ item }) => (
            <EntityRow
              kind="leagues"
              item={item}
              subtitle={[item.country, item.type === 'cup' ? 'Copa' : 'Liga'].filter(Boolean).join(' · ')}
            />
          )}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} colors={[theme.accent]} />
          }
          ListEmptyComponent={
            <EmptyState icon="trophy" title="Nenhuma liga encontrada" message="Tente buscar por outro nome." />
          }
        />
      )}
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: Spacing.three, paddingBottom: BottomTabInset + Spacing.four, flexGrow: 1 },
});
