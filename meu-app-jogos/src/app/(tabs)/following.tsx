import { Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { EntityRow } from '@/components/entity-row';
import { Icon } from '@/components/icon';
import { SectionTitle, TabScreen } from '@/components/screen';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { BottomTabInset, MinTouch, Radius, Spacing } from '@/constants/theme';
import { useFollows, useMe, usePushPermission, useUpdateMe } from '@/hooks/queries';
import { useTheme } from '@/hooks/use-theme';
import { reminderLabel } from '@/lib/dates';
import { getPushRegistrationError, requestPushPermissionWithExplanation } from '@/lib/push';

/** Central de interesses: ligas e times seguidos + preferências de aviso. */
export default function FollowingScreen() {
  const theme = useTheme();
  const follows = useFollows();
  const { permission, refresh } = usePushPermission();

  const leagues = follows.data?.leagues ?? [];
  const teams = follows.data?.teams ?? [];
  const nothing = follows.data && leagues.length === 0 && teams.length === 0;

  return (
    <TabScreen title="Seguindo">
      {follows.isPending ? (
        <LoadingState />
      ) : follows.isError && !follows.data ? (
        <ErrorState error={follows.error} onRetry={() => void follows.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl refreshing={follows.isRefetching} onRefresh={() => void follows.refetch()} colors={[theme.accent]} />
          }>
          {permission && permission !== 'granted' && (
            <PermissionBanner
              onPress={async () => {
                await requestPushPermissionWithExplanation();
                refresh();
              }}
            />
          )}
          {__DEV__ && permission === 'granted' && getPushRegistrationError() && (
            <Text style={{ color: theme.warning, fontSize: 12, marginTop: Spacing.two }}>
              [dev] Push não registrado: {getPushRegistrationError()}
            </Text>
          )}

          <ReminderSettings />

          {nothing ? (
            <EmptyState
              icon="star"
              title="Você ainda não segue nada"
              message="Siga ligas e times nas abas Ligas e Times para destacar os jogos deles e receber avisos."
            />
          ) : (
            <>
              <SectionTitle>Ligas seguidas ({leagues.length})</SectionTitle>
              {leagues.length === 0 ? (
                <Text style={[styles.none, { color: theme.textSecondary }]}>Nenhuma liga seguida.</Text>
              ) : (
                <View style={styles.group}>
                  {leagues.map((l) => (
                    <EntityRow key={l.id} kind="leagues" item={l} subtitle={l.notifications ? 'Avisos ativados' : 'Sem avisos'} />
                  ))}
                </View>
              )}

              <SectionTitle>Times seguidos ({teams.length})</SectionTitle>
              {teams.length === 0 ? (
                <Text style={[styles.none, { color: theme.textSecondary }]}>Nenhum time seguido.</Text>
              ) : (
                <View style={styles.group}>
                  {teams.map((t) => (
                    <EntityRow key={t.id} kind="teams" item={t} subtitle={t.notifications ? 'Avisos ativados' : 'Sem avisos'} />
                  ))}
                </View>
              )}
            </>
          )}
        </ScrollView>
      )}
    </TabScreen>
  );
}

function PermissionBanner({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.banner, { backgroundColor: theme.warningSoft }]}>
      <Icon name="bellOff" size={22} color={theme.warning} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: theme.text, fontWeight: '700' }}>Notificações desativadas</Text>
        <Text style={{ color: theme.text, fontSize: 13 }}>
          Você pode usar o app normalmente, mas não receberá avisos de jogos e resultados.
        </Text>
      </View>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        style={({ pressed }) => [styles.bannerButton, { backgroundColor: theme.warning, opacity: pressed ? 0.8 : 1 }]}>
        <Text style={{ color: theme.background, fontWeight: '700' }}>Ativar</Text>
      </Pressable>
    </View>
  );
}

/** Quando avisar: antecedência(s) do lembrete e aviso de resultado. Valem para todos os itens com sino ativo. */
function ReminderSettings() {
  const theme = useTheme();
  const me = useMe();
  const update = useUpdateMe();
  if (!me.data) return null;

  const selected = new Set(me.data.reminderOffsets);
  const toggle = (minutes: number) => {
    const next = new Set(selected);
    if (next.has(minutes)) next.delete(minutes);
    else next.add(minutes);
    update.mutate({ reminderOffsets: [...next].sort((a, b) => a - b) });
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text style={[styles.cardTitle, { color: theme.text }]}>Avisos antes do jogo</Text>
      <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
        Para ligas e times com o sino ativado. Escolha um ou mais horários.
      </Text>
      <View style={styles.chips}>
        {me.data.allowedReminderOffsets.map((m) => {
          const on = selected.has(m);
          return (
            <Pressable
              key={m}
              onPress={() => toggle(m)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={[
                styles.chip,
                { backgroundColor: on ? theme.accentSoft : theme.backgroundElement, borderColor: on ? theme.accent : 'transparent' },
              ]}>
              <Text style={{ color: on ? theme.accent : theme.text, fontWeight: on ? '700' : '500', fontSize: 13 }}>
                {reminderLabel(m)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {selected.size === 0 && (
        <Text style={{ color: theme.warning, fontSize: 13 }}>Nenhum horário escolhido: você não receberá lembretes.</Text>
      )}

      <View style={[styles.divider, { backgroundColor: theme.border }]} />

      <View style={styles.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>Resultado ao fim do jogo</Text>
          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>Placar final quando a partida terminar.</Text>
        </View>
        <Switch
          value={me.data.resultNotifications}
          onValueChange={(v) => update.mutate({ resultNotifications: v })}
          trackColor={{ true: theme.accent, false: theme.backgroundSelected }}
          thumbColor="#FFFFFF"
          accessibilityLabel="Notificar resultado ao fim do jogo"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: Spacing.three, paddingBottom: BottomTabInset + Spacing.four, flexGrow: 1 },
  group: { gap: Spacing.two },
  none: { fontSize: 14 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three - 4,
    padding: Spacing.three - 4,
    borderRadius: Radius.md,
    marginBottom: Spacing.three,
  },
  bannerButton: { minHeight: MinTouch - 6, paddingHorizontal: Spacing.three, borderRadius: Radius.pill, justifyContent: 'center' },
  card: { borderWidth: 1, borderRadius: Radius.md, padding: Spacing.three, gap: Spacing.two },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.one },
  chip: { minHeight: 36, paddingHorizontal: Spacing.three - 4, borderRadius: Radius.pill, borderWidth: 1.5, justifyContent: 'center' },
  divider: { height: 1, marginVertical: Spacing.two },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
});
