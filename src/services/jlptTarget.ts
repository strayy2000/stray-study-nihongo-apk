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

export function getCalendarWeekDates(referenceDateStr: string, weekOffset = 0): string[] {
  const base = parseLocalDate(referenceDateStr);
  const dowMon0 = (base.getDay() + 6) % 7; // 0=Sen .. 6=Min
  const monday = new Date(base.getFullYear(), base.getMonth(), base.getDate() - dowMon0 + weekOffset * 7);
  const result: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    result.push(formatLocalIso(d));
  }
  return result;
}

export function getCalendarMonthGrid(
  year: number,
  month0Based: number
): Array<{ iso: string | null; dayNum: number | null }> {
  const firstDay = new Date(year, month0Based, 1);
  const leadingNulls = (firstDay.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(year, month0Based + 1, 0).getDate();
  const cells: Array<{ iso: string | null; dayNum: number | null }> = [];
  for (let i = 0; i < leadingNulls; i++) {
    cells.push({ iso: null, dayNum: null });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      iso: formatLocalIso(new Date(year, month0Based, day)),
      dayNum: day,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ iso: null, dayNum: null });
  }
  return cells;
}

export function shiftYearMonth(
  year: number,
  month0Based: number,
  deltaMonths: number
): { year: number; month: number } {
  const d = new Date(year, month0Based + deltaMonths, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function formatMonthYearId(year: number, month0Based: number): string {
  const m = ((month0Based % 12) + 12) % 12;
  return `${MONTHS_ID[m]} ${year}`;
}

export function formatWeekRangeId(startIso: string, endIso: string): string {
  const s = parseLocalDate(startIso);
  const e = parseLocalDate(endIso);
  if (s.getFullYear() !== e.getFullYear()) {
    return `${s.getDate()} ${MONTHS_SHORT_ID[s.getMonth()]} – ${e.getDate()} ${MONTHS_SHORT_ID[e.getMonth()]} ${e.getFullYear()}`;
  }
  if (s.getMonth() === e.getMonth()) {
    return `${s.getDate()}–${e.getDate()} ${MONTHS_SHORT_ID[e.getMonth()]}`;
  }
  return `${s.getDate()} ${MONTHS_SHORT_ID[s.getMonth()]} – ${e.getDate()} ${MONTHS_SHORT_ID[e.getMonth()]}`;
}

export function getDayOfMonth(dateStr: string): number {
  return parseLocalDate(dateStr).getDate();
}

