/**
 * Datas sempre no fuso do aparelho: o "dia" é calculado localmente e enviado ao backend
 * como intervalo UTC, então "Hoje" respeita o horário local do usuário.
 */

const MS_DAY = 86_400_000;

export function startOfLocalDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, days: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Intervalo [início, fim) do dia local, em ISO UTC. */
export function dayRange(day: Date) {
  const start = startOfLocalDay(day);
  return { from: start.toISOString(), to: addDays(start, 1).toISOString() };
}

export function dayDiff(iso: string, now = new Date()) {
  const a = startOfLocalDay(new Date(iso)).getTime();
  const b = startOfLocalDay(now).getTime();
  return Math.round((a - b) / MS_DAY);
}

const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const weekdayFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });
const dayMonthFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
const longFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

export const formatTime = (iso: string) => timeFmt.format(new Date(iso));

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const shortWeekday = (d: Date) => capitalize(weekdayFmt.format(d).replace('.', ''));

/** "Hoje", "Amanhã", "Ontem" ou "Sáb 06/12". */
export function relativeDayLabel(date: Date, now = new Date()) {
  const diff = dayDiff(date.toISOString(), now);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Amanhã';
  if (diff === -1) return 'Ontem';
  return `${shortWeekday(date)} ${dayMonthFmt.format(date)}`;
}

/** Para a faixa de datas: rótulo curto + dia. */
export function dateChip(date: Date, now = new Date()) {
  const diff = dayDiff(date.toISOString(), now);
  const top = diff === 0 ? 'Hoje' : diff === 1 ? 'Amanhã' : diff === -1 ? 'Ontem' : shortWeekday(date);
  return { top, bottom: dayMonthFmt.format(date) };
}

/** "sábado, 6 de dezembro". */
export const formatLongDate = (iso: string) => longFmt.format(new Date(iso));

export function reminderLabel(minutes: number) {
  if (minutes % 1440 === 0) return minutes === 1440 ? '1 dia antes' : `${minutes / 1440} dias antes`;
  if (minutes % 60 === 0) return minutes === 60 ? '1 hora antes' : `${minutes / 60} horas antes`;
  return `${minutes} min antes`;
}
