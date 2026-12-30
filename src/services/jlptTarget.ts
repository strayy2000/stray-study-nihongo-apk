import type { JlptLevel, TargetJlptConfig } from '../types';

export interface JlptSessionOption {
  sessionType: 'july' | 'december';
  label: string;
  dateStr: string; // YYYY-MM-DD
  formattedFull: string; // "Minggu, 4 Juli 2027"
  formattedShort: string; // "4 Jul 2027"
  daysLeft: number;
}

const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const MONTHS_SHORT_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];
export const WEEKDAYS_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export function formatLocalIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getTodayIso(now = new Date()): string {
  return formatLocalIso(now);
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDaysIso(dateStr: string, offsetDays: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + offsetDays);
  return formatLocalIso(d);
}

export function formatWeekdayShortId(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return WEEKDAYS_SHORT_ID[d.getDay()];
}

export function formatDayMonthShortId(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return `${d.getDate()} ${MONTHS_SHORT_ID[d.getMonth()]}`;
}

export function formatWeekdayDateShortId(dateStr: string): string {
  return `${formatWeekdayShortId(dateStr)}, ${formatDayMonthShortId(dateStr)}`;
}

export function getNextMondayIso(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = d.getDay(); // 0=Min, 1=Sen, ...
  const daysUntilNextMonday = ((8 - day) % 7) || 7;
  d.setDate(d.getDate() + daysUntilNextMonday);
  return formatLocalIso(d);
}

export function formatShortDateId(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return `${d.getDate()} ${MONTHS_SHORT_ID[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatFullDateId(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  return `${days[d.getDay()]}, ${d.getDate()} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
}

/** First Sunday of given 1-based month (July=7, December=12). */
export function getFirstSunday(year: number, month1Based: number): Date {
  const d = new Date(year, month1Based - 1, 1);
  while (d.getDay() !== 0) {
    d.setDate(d.getDate() + 1);
  }
  return d;
}

export function calcDaysLeft(targetDateStr: string, now = new Date()): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = parseLocalDate(targetDateStr);
  const diffMs = target.getTime() - today.getTime();
  return Math.max(0, Math.round(diffMs / 86400000));
}

export function getUpcomingJlptSessions(now = new Date()): JlptSessionOption[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const candidates: Array<{ type: 'july' | 'december'; year: number; date: Date }> = [];

  for (let y = today.getFullYear(); y <= today.getFullYear() + 2; y++) {
    const july = getFirstSunday(y, 7);
    if (july.getTime() >= today.getTime()) {
      candidates.push({ type: 'july', year: y, date: july });
    }
    const dec = getFirstSunday(y, 12);
    if (dec.getTime() >= today.getTime()) {
      candidates.push({ type: 'december', year: y, date: dec });
    }
  }

  candidates.sort((a, b) => a.date.getTime() - b.date.getTime());
  return candidates.slice(0, 2).map((c) => {
    const dateStr = formatLocalIso(c.date);
    return {
      sessionType: c.type,
      label: c.type === 'july' ? `JLPT Juli ${c.year}` : `JLPT Desember ${c.year}`,
      dateStr,
      formattedFull: formatFullDateId(dateStr),
      formattedShort: formatShortDateId(dateStr),
      daysLeft: calcDaysLeft(dateStr, today),
    };
  });
}

export function getDefaultTargetConfig(level: JlptLevel = 'n2', now = new Date()): TargetJlptConfig {
  const next = getUpcomingJlptSessions(now)[0];
  return {
    level,
    sessionType: next.sessionType,
    targetDate: next.dateStr,
    customPace: null,
    startDate: getTodayIso(now),
  };
}

export function calcAutoPace(remainingWords: number, daysLeft: number): number {
  if (remainingWords <= 0) return 0;
  return Math.max(1, Math.ceil(remainingWords / Math.max(1, daysLeft)));
}

export function calcEstimatedFinishDate(remainingWords: number, dailyPace: number, now = new Date()): string {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (remainingWords <= 0) return formatShortDateId(formatLocalIso(today));
  const pace = Math.max(1, dailyPace);
  const daysNeeded = Math.ceil(remainingWords / pace);
  const end = new Date(today.getTime());
  end.setDate(end.getDate() + daysNeeded);
  return formatShortDateId(formatLocalIso(end));
}
