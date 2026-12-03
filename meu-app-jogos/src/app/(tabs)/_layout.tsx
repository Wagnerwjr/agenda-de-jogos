import { NativeTabs } from 'expo-router/native-tabs';
import { useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';

/** Barra inferior com as 4 áreas da especificação: Jogos, Ligas, Times e Seguindo. */
export default function TabLayout() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <NativeTabs
      backgroundColor={colors.surface}
      indicatorColor={colors.accentSoft}
      labelStyle={{ selected: { color: colors.accent } }}
      iconColor={{ selected: colors.accent }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Jogos</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="soccerball" md="sports_soccer" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="leagues">
        <NativeTabs.Trigger.Label>Ligas</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="trophy" md="emoji_events" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="teams">
        <NativeTabs.Trigger.Label>Times</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="shield" md="shield" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="following">
        <NativeTabs.Trigger.Label>Seguindo</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="star" md="star" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
