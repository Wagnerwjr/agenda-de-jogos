import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { MatchCard } from '@/components/match-card';
import { TabScreen } from '@/components/screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { BottomTabInset, MinTouch, Radius, Spacing } from '@/constants/theme';
import { useMatches, useMe } from '@/hooks/queries';
import { useTheme } from '@/hooks/use-theme';
import { addDays, dateChip, formatLongDate, startOfLocalDay } from '@/lib/dates';

export default function GamesScreen() {
  const theme = useTheme();
  const [offset, setOffset] = useState(0);
  // Prioridade: o que o usuário segue. "Todos" fica como segunda opção.
  const [followedOnly, setFollowedOnly] = useState(true);
  const today = startOfLocalDay(new Date());
  const day = addDays(today, offset);
  const query = useMatches(day, followedOnly);
  // Ontem (resultados), hoje e os dias à frente que o servidor tem (plano gratuito da API: só amanhã).
  const daysAhead = useMe().data?.scheduleDaysAhead ?? 1;
  const dayOffsets = Array.from({ length: daysAhead + 2 }, (_, i) => i - 1);

  return (
    <TabScreen title="Jogos" subtitle={capitalize(formatLongDate(day.toISOString()))}>
      <DateStrip today={today} offsets={dayOffsets} selected={offset} onSelect={setOffset} />

      <View style={[styles.segment, { backgroundColor: theme.backgroundElement }]} accessibilityRole="tablist">
        {[
          { label: 'Seguindo', value: true },
          { label: 'Todos', value: false },
        ].map((opt) => {
          const active = followedOnly === opt.value;
          return (
            <Pressable
              key={opt.label}
              onPress={() => setFollowedOnly(opt.value)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[styles.segmentItem, active && { backgroundColor: theme.surface }]}>
              <Text style={{ color: active ? theme.text : theme.textSecondary, fontWeight: active ? '700' : '500' }}>
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {query.isPending ? (
        <LoadingState label="Carregando jogos…" />
      ) : query.isError && !query.data ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <FlatList
          data={query.data}
          keyExtractor={(m) => String(m.id)}
          renderItem={({ item }) => <MatchCard match={item} />}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={{ height: Spacing.two }} />}
          refreshControl={
            <RefreshControl
              refreshing={query.isRefetching}
              onRefresh={() => void query.refetch()}
              colors={[theme.accent]}
              tintColor={theme.accent}
            />
          }
          ListEmptyComponent={
            followedOnly ? (
              <EmptyState
                icon="star"
                title="Nenhum jogo do que você segue"
                message="Não há partidas dos seus times e ligas nesta data. Siga mais itens nas abas Ligas e Times."
              />
            ) : (
              <EmptyState title="Nenhum jogo nesta data" message="Escolha outro dia para ver a programação." />
            )
          }
        />
      )}
    </TabScreen>
  );
}

function DateStrip({
  today,
  offsets,
  selected,
  onSelect,
}: {
  today: Date;
  offsets: number[];
  selected: number;
  onSelect: (o: number) => void;
}) {
  const theme = useTheme();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollable = offsets.length > 4;

  // Com muitos dias, começa mostrando "Hoje" (o primeiro item é "Ontem").
  useEffect(() => {
    if (scrollable) scrollRef.current?.scrollTo({ x: 52, animated: false });
  }, [scrollable]);

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.stripScroll}
      contentContainerStyle={styles.strip}
      accessibilityRole="tablist">
      {offsets.map((o) => {
        const date = addDays(today, o);
        const chip = dateChip(date, today);
        const active = o === selected;
        return (
          <Pressable
            key={o}
            onPress={() => onSelect(o)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${chip.top}, ${chip.bottom}`}
            style={[
              styles.chip,
              {
                backgroundColor: active ? theme.accent : theme.surface,
                borderColor: active ? theme.accent : o === 0 ? theme.accent : theme.border,
              },
            ]}>
            <Text style={[styles.chipTop, { color: active ? theme.accentText : o === 0 ? theme.accent : theme.text }]}>
              {chip.top}
            </Text>
            <Text style={[styles.chipBottom, { color: active ? theme.accentText : theme.textSecondary }]}>
              {chip.bottom}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const styles = StyleSheet.create({
  // flexGrow: 0 impede a faixa de datas de crescer para ocupar o espaço livre quando há poucos jogos.
  stripScroll: { flexGrow: 0, flexShrink: 0 },
  strip: { paddingHorizontal: Spacing.three, gap: Spacing.two, paddingBottom: Spacing.two, alignItems: 'flex-start' },
  chip: {
    width: 80,
    height: 56,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipTop: { fontSize: 14, fontWeight: '700' },
  chipBottom: { fontSize: 12 },
  segment: {
    flexDirection: 'row',
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.two,
    padding: 3,
    borderRadius: Radius.md,
  },
  segmentItem: { flex: 1, minHeight: MinTouch - 6, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.sm },
  list: { paddingHorizontal: Spacing.three, paddingTop: Spacing.one, paddingBottom: BottomTabInset + Spacing.four, flexGrow: 1 },
});
