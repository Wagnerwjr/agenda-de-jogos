import { SymbolView } from 'expo-symbols';
import type { ColorValue } from 'react-native';

/** Ícones nativos: SF Symbols no iOS e Material Symbols no Android. */
const ICONS = {
  star: { ios: 'star.fill', android: 'star' },
  bell: { ios: 'bell.fill', android: 'notifications_active' },
  bellOff: { ios: 'bell.slash', android: 'notifications_off' },
  search: { ios: 'magnifyingglass', android: 'search' },
  chevron: { ios: 'chevron.right', android: 'chevron_right' },
  location: { ios: 'mappin.and.ellipse', android: 'location_on' },
  calendar: { ios: 'calendar', android: 'calendar_today' },
  offline: { ios: 'wifi.slash', android: 'wifi_off' },
  error: { ios: 'exclamationmark.triangle', android: 'error' },
  trophy: { ios: 'trophy', android: 'emoji_events' },
  soccer: { ios: 'soccerball', android: 'sports_soccer' },
  close: { ios: 'xmark', android: 'close' },
  stadium: { ios: 'sportscourt', android: 'stadium' },
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color: ColorValue }) {
  const n = ICONS[name];
  return (
    <SymbolView
      name={{ ios: n.ios, android: n.android, web: n.android }}
      size={size}
      tintColor={color}
      accessible={false}
      importantForAccessibility="no"
    />
  );
}
