import '@/global.css';

import { Platform } from 'react-native';

/**
 * Paleta do app (claro/escuro). Contrastes do texto sobre os fundos atendem WCAG AA.
 * "accent" é usado em botões e destaques de itens seguidos; "live" para jogos ao vivo.
 */
export const Colors = {
  light: {
    text: '#0B0F14',
    textSecondary: '#5A616C',
    background: '#F4F5F7',
    surface: '#FFFFFF',
    backgroundElement: '#ECEEF1',
    backgroundSelected: '#DDE1E6',
    border: '#E1E4E8',
    accent: '#0A7F49',
    accentText: '#FFFFFF',
    accentSoft: '#E2F4EA',
    live: '#C9262B',
    liveSoft: '#FCE8E8',
    warning: '#8A5A00',
    warningSoft: '#FFF3DC',
  },
  dark: {
    text: '#F3F5F7',
    textSecondary: '#A3AAB4',
    background: '#0B0D10',
    surface: '#16191D',
    backgroundElement: '#1F2328',
    backgroundSelected: '#2B3037',
    border: '#272C32',
    accent: '#34C77F',
    accentText: '#04140B',
    accentSoft: '#11291C',
    live: '#FF6B6F',
    liveSoft: '#3A1517',
    warning: '#F0B54A',
    warningSoft: '#33260F',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', serif: 'ui-serif', rounded: 'ui-rounded', mono: 'ui-monospace' },
  default: { sans: 'normal', serif: 'serif', rounded: 'normal', mono: 'monospace' },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

/** Área mínima de toque confortável (acessibilidade). */
export const MinTouch = 44;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
