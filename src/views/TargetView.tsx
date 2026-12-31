import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Languages,
  Layers,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Trophy,
} from 'lucide-react';
import type {
  AppSettings,
  BunpouDataset,
  JlptLevel,
  KotobaDataset,
  QuizHistoryItem,
  ReminderSessionSlot,
  TargetJlptConfig,
} from '../types';
import {
  addDaysIso,
  calcAutoPace,
  calcDaysLeft,
  calcEstimatedFinishDate,
  formatFullDateId,
  formatLocalIso,
  formatMonthYearId,
  formatWeekRangeId,
  formatWeekdayDateShortId,
  formatWeekdayShortId,
  getCalendarMonthGrid,
  getCalendarWeekDates,
  getDayOfMonth,
  getNextMondayIso,
  getTodayIso,
  getUpcomingJlptSessions,
  parseLocalDate,
  shiftYearMonth,
} from '../services/jlptTarget';
import {
  EXTRA_SESSION_CANDIDATES,
  PRESET_SESSIONS_1X,
  PRESET_SESSIONS_2X,
  PRESET_SESSIONS_3X,
  normalizeReminderSessions,
} from '../services/notifications';
import {
  buildWeeklySchedule,
  getCurrentSchedulePosition,
  splitRangeIntoSessions,
  type ScheduleAction,
  type ScheduleDayType,
  type ScheduleTask,
} from '../services/studySchedule';

export type TimerTagId = string;

export interface StudyTimerControls {
  mode: 'countdown' | 'stopwatch';
  presetMin: number;
  tag: TimerTagId;
  running: boolean;
  elapsedSec: number;
  setMode: (mode: 'countdown' | 'stopwatch') => void;
  setPresetMin: (min: number) => void;
  setTag: (tag: TimerTagId) => void;
  toggleStartPause: () => void;
  reset: () => void;
  saveNow: () => void;
}

interface TargetViewProps {
  currentConfig: TargetJlptConfig;
  wordStatsByLevel: Record<JlptLevel, { total: number; learned: number }>;
  todayLearnedCount: number;
  settings: AppSettings;
  reminderMessage: string;
  targetKotobaData: KotobaDataset | null;
  targetBunpouData: BunpouDataset | null;
  targetLearnedMap: Record<string, number[]>;
  targetFlashcardMastered: number;
  quizHistory: QuizHistoryItem[];
  dailyLearned: Record<string, number>;
  studySecondsByDate: Record<string, number>;
  difficultCount: number;
  scheduleDone: Record<string, boolean>;
  timer: StudyTimerControls;
  initialSubTab?: 'jadwal' | 'stat' | 'atur';
  subTabRequestKey?: number;
  onSave: (cfg: TargetJlptConfig) => void;
  onQuickChangeLevel: (lv: JlptLevel) => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onToggleScheduleTask: (taskKey: string, childSlotIds?: string[]) => void;
  onToggleKotobaSession: (
    parentTaskKey: string,
    slotId: string,
    allSlotIds: string[]
  ) => void;
  onExecuteScheduleAction: (action: ScheduleAction) => void;
}

function formatClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function TargetView({
  currentConfig,
  wordStatsByLevel,
  todayLearnedCount,
  settings,
  reminderMessage,
  targetKotobaData,
  targetBunpouData,
  targetLearnedMap,
  targetFlashcardMastered,
  quizHistory,
  dailyLearned,
  studySecondsByDate,
  difficultCount,
  scheduleDone,
  timer,
  initialSubTab = 'jadwal',
  subTabRequestKey = 0,
  onSave,
  onQuickChangeLevel,
  onUpdateSettings,
  onToggleScheduleTask,
  onToggleKotobaSession,
  onExecuteScheduleAction,
}: TargetViewProps) {
  const isDark = settings.theme === 'dark';
  const sessions = useMemo(() => getUpcomingJlptSessions(), []);
  const todayIso = useMemo(() => getTodayIso(), []);
  const todayParsed = useMemo(() => parseLocalDate(todayIso), [todayIso]);
  const nextMondayIso = useMemo(() => getNextMondayIso(), []);
  const effectiveSavedStartDate = currentConfig.startDate || todayIso;

  const reminderSessions = useMemo(
    () => normalizeReminderSessions(settings.reminderSessions),
    [settings.reminderSessions]
  );
  const enabledSessions = useMemo(
    () => reminderSessions.filter((s) => s.enabled),
    [reminderSessions]
  );
  const totalSessionWords = useMemo(
    () => enabledSessions.reduce((acc, s) => acc + s.words, 0) || 50,
    [enabledSessions]
  );

  const [subTab, setSubTab] = useState<'jadwal' | 'stat' | 'atur'>(initialSubTab);

  useEffect(() => {
    if (subTabRequestKey > 0) {
      setSubTab(initialSubTab);
    }
  }, [subTabRequestKey, initialSubTab]);

  const [statRange, setStatRange] = useState<'mingguan' | 'bulanan'>('mingguan');
  const [chartMetric, setChartMetric] = useState<'kotoba' | 'menit'>('kotoba');
  const [statWeekOffset, setStatWeekOffset] = useState(0);
  const [statMonthOffset, setStatMonthOffset] = useState(0);
  const [selectedStatDate, setSelectedStatDate] = useState(todayIso);
  const [expandedBunpouKeys, setExpandedBunpouKeys] = useState<Record<string, boolean>>({});
  const [weekSummaryOpen, setWeekSummaryOpen] = useState(false);

  const [weekNum, setWeekNum] = useState(1);
  const [selectedDayIdx, setSelectedDayIdx] = useState(0);

  const [level, setLevel] = useState<JlptLevel>(currentConfig.level);
  const [sessionType, setSessionType] = useState<TargetJlptConfig['sessionType']>(
    currentConfig.sessionType
  );
  const [targetDate, setTargetDate] = useState(
    currentConfig.targetDate || sessions[0].dateStr
  );
  const [startDate, setStartDate] = useState(effectiveSavedStartDate);
  const [customPace, setCustomPace] = useState<number | null>(currentConfig.customPace);

  // Sync draft form when saved target config changes
  useEffect(() => {
    setLevel(currentConfig.level);
    setSessionType(currentConfig.sessionType);
    setTargetDate(currentConfig.targetDate || sessions[0].dateStr);
    setStartDate(effectiveSavedStartDate);
    setCustomPace(currentConfig.customPace);
  }, [
    currentConfig.level,
    currentConfig.sessionType,
    currentConfig.targetDate,
    currentConfig.customPace,
    effectiveSavedStartDate,
    sessions,
  ]);

  // Estimate total exam weeks for snapping to "today" when level or startDate changes
  const snapWeeksCount = useMemo(() => {
    const kotobaDays = targetKotobaData
      ? Object.keys(targetKotobaData.days).length
      : currentConfig.level === 'n2'
        ? 35
        : currentConfig.level === 'n3'
          ? 22
          : 25;
    const bunpouChs = targetBunpouData
      ? targetBunpouData.chapters.length
      : currentConfig.level === 'n2'
        ? 15
        : currentConfig.level === 'n3'
          ? 13
          : 25;
    const matWeeks = Math.max(Math.ceil(kotobaDays / 2), bunpouChs);
    const examWeeks = Math.ceil(calcDaysLeft(currentConfig.targetDate) / 7);
    return Math.max(matWeeks, examWeeks);
  }, [currentConfig.level, currentConfig.targetDate, targetKotobaData, targetBunpouData]);

  // Jump to current schedule position when target level or startDate changes
  useEffect(() => {
    const pos = getCurrentSchedulePosition(effectiveSavedStartDate, snapWeeksCount);
    setWeekNum(pos.weekNum);
    setSelectedDayIdx(pos.dayIdx);
  }, [currentConfig.level, effectiveSavedStartDate]); // eslint-disable-line react-hooks/exhaustive-deps

  // Build active weekly schedule plan for the saved target level
  const plan = useMemo(
    () =>
      buildWeeklySchedule({
        level: currentConfig.level,
        weekNum,
        targetDate: currentConfig.targetDate,
        startDate: effectiveSavedStartDate,
        kotobaData: targetKotobaData,
        bunpouData: targetBunpouData,
        difficultCount,
      }),
    [
      currentConfig.level,
      currentConfig.targetDate,
      effectiveSavedStartDate,
      weekNum,
      targetKotobaData,
      targetBunpouData,
      difficultCount,
    ]
  );

  // Saved target hero metrics
  const savedStats = wordStatsByLevel[currentConfig.level] || { total: 0, learned: 0 };
  const savedDaysLeft = calcDaysLeft(currentConfig.targetDate);
  const savedLearnedPct =
    savedStats.total > 0
      ? Math.round((savedStats.learned / savedStats.total) * 100)
      : 0;

  // 3-pillar counts
  const completedKotobaDays = useMemo(() => {
    let count = 0;
    const totalDays = plan.totalKotobaDays;
    for (let d = 1; d <= totalDays; d++) {
      const words = targetKotobaData?.days[String(d)] || [];
      const learnedCount = (targetLearnedMap[String(d)] || []).length;
      const byWords = words.length > 0 && learnedCount / words.length >= 0.8;

      const w = Math.ceil(d / 2);
      const isSecond = d % 2 === 0;
      const k1 = `${currentConfig.level}_w${w}_d${isSecond ? 3 : 0}_${
        isSecond ? 'kt_b1' : 'kt_a1'
      }`;
      const k2 = `${currentConfig.level}_w${w}_d${isSecond ? 4 : 1}_${
        isSecond ? 'kt_b2' : 'kt_a2'
      }`;
      const bySchedule = Boolean(scheduleDone[k1] && scheduleDone[k2]);
      if (byWords || bySchedule) count += 1;
    }
    return count;
  }, [
    plan.totalKotobaDays,
    targetKotobaData,
    targetLearnedMap,
    scheduleDone,
    currentConfig.level,
  ]);

  const completedBunpouChapters = useMemo(() => {
    let count = 0;
    for (let w = 1; w <= plan.totalBunpouChapters; w++) {
      const p = `${currentConfig.level}_w${w}`;
      const quizDone = Boolean(scheduleDone[`${p}_d5_bp_quiz`]);
      const allStudyDone = Boolean(
        scheduleDone[`${p}_d0_bp_s0`] &&
          scheduleDone[`${p}_d1_bp_s1`] &&
          scheduleDone[`${p}_d3_bp_s2`] &&
          scheduleDone[`${p}_d4_bp_s3`]
      );
      if (quizDone || allStudyDone) count += 1;
    }
    return count;
  }, [plan.totalBunpouChapters, scheduleDone, currentConfig.level]);

  const levelSimAttempts = useMemo(
    () => quizHistory.filter((h) => h.level === currentConfig.level),
    [quizHistory, currentConfig.level]
  );

  const levelSimCount = useMemo(() => {
    const titles = new Set<string>();
    for (const h of levelSimAttempts) {
      titles.add(h.title);
    }
    return titles.size;
  }, [levelSimAttempts]);

  const avgSimScore = useMemo(() => {
    if (!levelSimAttempts.length) return null;
    const sum = levelSimAttempts.reduce((acc, h) => acc + (Number(h.score) || 0), 0);
    return Math.round(sum / levelSimAttempts.length);
  }, [levelSimAttempts]);

  // Quiz dates set & count per date for streak & calendar details
  const { quizDateSet, quizCountByDate } = useMemo(() => {
    const s = new Set<string>();
    const counts: Record<string, number> = {};
    for (const h of quizHistory) {
      if (!h.date) continue;
      const d = new Date(h.date);
      if (!Number.isNaN(d.getTime())) {
        const iso = formatLocalIso(d);
        s.add(iso);
        counts[iso] = (counts[iso] || 0) + 1;
      }
    }
    return { quizDateSet: s, quizCountByDate: counts };
  }, [quizHistory]);

  const streakDays = useMemo(() => {
    const isActive = (iso: string) =>
      (dailyLearned[iso] || 0) > 0 ||
      (studySecondsByDate[iso] || 0) > 0 ||
      quizDateSet.has(iso);
    let cursor = todayIso;
    if (!isActive(cursor)) {
      cursor = addDaysIso(todayIso, -1);
    }
    let streak = 0;
    for (let i = 0; i < 365; i++) {
      if (isActive(cursor)) {
        streak += 1;
        cursor = addDaysIso(cursor, -1);
      } else {
        break;
      }
    }
    return streak;
  }, [dailyLearned, studySecondsByDate, quizDateSet, todayIso]);

  const last7Days = useMemo(() => {
    const rows: Array<{
      iso: string;
      weekday: string;
      words: number;
      seconds: number;
      minutes: number;
      isToday: boolean;
    }> = [];
    for (let offset = -6; offset <= 0; offset++) {
      const iso = addDaysIso(todayIso, offset);
      const sec = studySecondsByDate[iso] || 0;
      rows.push({
        iso,
        weekday: formatWeekdayShortId(iso),
        words: dailyLearned[iso] || 0,
        seconds: sec,
        minutes: Math.round(sec / 60),
        isToday: offset === 0,
      });
    }
    return rows;
  }, [todayIso, dailyLearned, studySecondsByDate]);

  // Calendar-aligned weekly stats (always Mon–Sun)
  const calWeekDays = useMemo(() => {
    const isos = getCalendarWeekDates(todayIso, statWeekOffset);
    return isos.map((iso) => {
      const sec = studySecondsByDate[iso] || 0;
      return {
        iso,
        weekday: formatWeekdayShortId(iso),
        dayNum: getDayOfMonth(iso),
        words: dailyLearned[iso] || 0,
        seconds: sec,
        minutes: Math.round(sec / 60),
        quizzes: quizCountByDate[iso] || 0,
        isToday: iso === todayIso,
        isFuture: iso > todayIso,
      };
    });
  }, [todayIso, statWeekOffset, dailyLearned, studySecondsByDate, quizCountByDate]);

  const calWeekRangeLabel = useMemo(() => {
    if (calWeekDays.length < 7) return '';
    return formatWeekRangeId(calWeekDays[0].iso, calWeekDays[6].iso);
  }, [calWeekDays]);

  // Calendar-aligned monthly stats (real calendar month grid, Mon–Sun)
  const calMonthData = useMemo(() => {
    const { year, month } = shiftYearMonth(
      todayParsed.getFullYear(),
      todayParsed.getMonth(),
      statMonthOffset
    );
    const cells = getCalendarMonthGrid(year, month).map((c) => {
      if (!c.iso || c.dayNum === null) {
        return {
          iso: null as string | null,
          dayNum: null as number | null,
          words: 0,
          seconds: 0,
          minutes: 0,
          quizzes: 0,
          isToday: false,
          isFuture: false,
        };
      }
      const sec = studySecondsByDate[c.iso] || 0;
      return {
        iso: c.iso,
        dayNum: c.dayNum,
        words: dailyLearned[c.iso] || 0,
        seconds: sec,
        minutes: Math.round(sec / 60),
        quizzes: quizCountByDate[c.iso] || 0,
        isToday: c.iso === todayIso,
        isFuture: c.iso > todayIso,
      };
    });
    const realDays = cells.filter((c) => c.iso !== null);
    return {
      year,
      month,
      label: formatMonthYearId(year, month),
      cells,
      realDays,
      daysInMonth: realDays.length,
    };
  }, [todayParsed, statMonthOffset, todayIso, dailyLearned, studySecondsByDate, quizCountByDate]);

  const todaySeconds = studySecondsByDate[todayIso] || 0;
  const todayMinLabel =
    todaySeconds === 0
      ? '0 mnt'
      : todaySeconds < 60
        ? '<1 mnt'
        : `${Math.round(todaySeconds / 60)} mnt`;
  const week7Min = Math.round(last7Days.reduce((acc, r) => acc + r.seconds, 0) / 60);

  const bufferWeeks = Math.max(0, plan.totalExamWeeks - plan.totalMaterialWeeks);
  const kotobaDayPct =
    plan.totalKotobaDays > 0
      ? Math.round((completedKotobaDays / plan.totalKotobaDays) * 100)
      : 0;

  // Draft calculator metrics (for Atur Target tab)
  const stats = wordStatsByLevel[level] || { total: 0, learned: 0 };
  const remaining = Math.max(0, stats.total - stats.learned);
  const daysLeft = calcDaysLeft(targetDate);
  const autoPace = calcAutoPace(remaining, daysLeft);
  const activePace = customPace ?? autoPace;
  const estFinish = calcEstimatedFinishDate(remaining, activePace);
  const presetValues = [...new Set([autoPace || 15, 25, 50])].sort((a, b) => a - b);

  const hasUnsavedChanges =
    level !== currentConfig.level ||
    sessionType !== currentConfig.sessionType ||
    targetDate !== currentConfig.targetDate ||
    startDate !== effectiveSavedStartDate ||
    customPace !== currentConfig.customPace;

  const selectedDay = plan.days[selectedDayIdx] || plan.days[0];
  const selectedDayDoneCount = selectedDay.tasks.filter((t) =>
    Boolean(scheduleDone[t.key])
  ).length;

  // Timer derived display
  const timerTargetSec = timer.presetMin * 60;
  const timerDisplaySec =
    timer.mode === 'countdown'
      ? Math.max(0, timerTargetSec - timer.elapsedSec)
      : timer.elapsedSec;
  const timerPct =
    timer.mode === 'countdown'
      ? Math.min(100, Math.round((timer.elapsedSec / Math.max(1, timerTargetSec)) * 100))
      : 0;
  const timerStatusText = timer.running
    ? 'Sedang berjalan'
    : timer.elapsedSec > 0
      ? 'Dijeda'
      : 'Siap fokus';

  const timerTagOptions = useMemo(() => {
    const dynamic = enabledSessions.map((slot) => ({
      id: slot.id,
      label: `${slot.label} · ${slot.words}`,
    }));
    return [
      ...dynamic,
      { id: 'bunpou', label: 'Bunpou' },
      { id: 'fukushu', label: 'Fukushu' },
    ];
  }, [enabledSessions]);

  const activeTimerTag = timerTagOptions.some((o) => o.id === timer.tag)
    ? timer.tag
    : timerTagOptions[0]?.id || 'bunpou';

  function selectSession(type: 'july' | 'december', dateStr: string) {
    setSessionType(type);
    setTargetDate(dateStr);
    setCustomPace(null);
  }

  function applySessionPreset(preset: ReminderSessionSlot[]) {
    const next = preset.map((s) => ({ ...s }));
    const last = next[next.length - 1];
    onUpdateSettings({
      reminderSessions: next,
      ...(last ? { reminderTime: last.time } : {}),
    });
    if (next[0]) timer.setTag(next[0].id);
  }

  function updateSessionSlot(
    id: string,
    partial: Partial<ReminderSessionSlot>
  ) {
    const next = reminderSessions.map((s) => (s.id === id ? { ...s, ...partial } : s));
    const last = next[next.length - 1];
    onUpdateSettings({
      reminderSessions: next,
      ...(last ? { reminderTime: last.time } : {}),
    });
  }

  function addSessionSlot() {
    if (reminderSessions.length >= 4) return;
    const usedIds = new Set(reminderSessions.map((s) => s.id));
    const candidate =
      EXTRA_SESSION_CANDIDATES.find((c) => !usedIds.has(c.id)) || {
        id: `sesi${reminderSessions.length + 1}`,
        label: `Sesi ${reminderSessions.length + 1}`,
        enabled: true,
        time: '16:00',
        words: 10,
      };
    const next = [...reminderSessions, { ...candidate }];
    onUpdateSettings({ reminderSessions: next });
  }

  function removeSessionSlot(id: string) {
    if (reminderSessions.length <= 1) return;
    const next = reminderSessions.filter((s) => s.id !== id);
    const last = next[next.length - 1];
    onUpdateSettings({
      reminderSessions: next,
      ...(last ? { reminderTime: last.time } : {}),
    });
    if (timer.tag === id && next[0]) {
      timer.setTag(next[0].id);
    }
  }

  function getDotClass(type: ScheduleDayType, active: boolean): string {
    if (type === 'review') return active ? 'bg-amber-300' : 'bg-amber-500';
    if (type === 'free') return active ? 'bg-emerald-300' : 'bg-emerald-500';
    return active ? 'bg-white' : 'bg-primary';
  }

  function getHeaderTagClass(type: ScheduleDayType, isToday: boolean): string {
    if (isToday) {
      return 'bg-primary-soft text-accent';
    }
    if (type === 'review') {
      return isDark
        ? 'bg-amber-500/15 text-amber-300'
        : 'bg-amber-50 text-amber-700';
    }
    if (type === 'free') {
      return isDark
        ? 'bg-emerald-500/15 text-emerald-300'
        : 'bg-emerald-50 text-emerald-700';
    }
    return 'bg-subtle text-muted';
  }

  function getTaskVisual(task: ScheduleTask) {
    if (task.action.kind === 'kotoba') {
      return {
        Icon: BookOpen,
        iconTextClass: isDark ? 'text-sky-400' : 'text-sky-600',
      };
    }
    if (
      task.action.kind === 'flashcard-part' ||
      task.action.kind === 'flashcard-day' ||
      task.action.kind === 'flashcard-picker'
    ) {
      return {
        Icon: Layers,
        iconTextClass: isDark ? 'text-violet-400' : 'text-violet-600',
      };
    }
    if (task.action.kind === 'bunpou-chapter') {
      return {
        Icon: Languages,
        iconTextClass: isDark ? 'text-teal-400' : 'text-teal-600',
      };
    }
    return {
      Icon: Trophy,
      iconTextClass: isDark ? 'text-amber-400' : 'text-amber-600',
    };
  }

  function getRangeLearnedCount(day: number, start: number, end: number): number {
    const arr = targetLearnedMap[String(day)];
    if (!arr || arr.length === 0) return 0;
    let count = 0;
    for (const no of arr) {
      if (no >= start && no <= end) count += 1;
    }
    return count;
  }

  function toggleBunpouExpand(taskKey: string) {
    setExpandedBunpouKeys((prev) => ({
      ...prev,
      [taskKey]: !prev[taskKey],
    }));
  }

  const activeModeCount = enabledSessions.length;
  const kotobaHeroPct = Math.min(
    100,
    Math.max(
      savedStats.learned > 0 || completedKotobaDays > 0 ? 6 : 0,
      Math.max(savedLearnedPct, kotobaDayPct)
    )
  );
  const bunpouHeroPct =
    plan.totalBunpouChapters > 0
      ? Math.min(100, Math.round((completedBunpouChapters / plan.totalBunpouChapters) * 100))
      : 0;
  const simHeroPct =
    plan.totalSimPackages > 0
      ? Math.min(100, Math.round((levelSimCount / plan.totalSimPackages) * 100))
      : 0;

  const selectedDayProgressPct =
    selectedDay.tasks.length > 0
      ? Math.round((selectedDayDoneCount / selectedDay.tasks.length) * 100)
      : 0;

  const timerRingR = 76;
  const timerRingC = 2 * Math.PI * timerRingR;
  const timerRingPct =
    timer.mode === 'countdown'
      ? Math.min(100, Math.max(0, timerPct))
      : Math.min(100, ((timer.elapsedSec % 60) / 60) * 100);
  const timerRingOffset = timerRingC * (1 - timerRingPct / 100);

  return (
    <div className="px-[14px] pt-3 pb-6 space-y-3.5">
      {/* 1. Focal High-Contrast Hero Card (Quick N4/N3/N2 Switcher + 3-Pillar Mini Bars) */}
      <section className="rounded-[22px] p-4 border bg-[var(--hero-bg)] border-[var(--hero-border)] text-[var(--hero-ink)] shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--hero-accent)] whitespace-nowrap">
              Target
            </span>
            <div
              className="p-0.5 rounded-full bg-[var(--hero-chip-bg)] flex items-center gap-0.5"
              role="group"
              aria-label="Pilih level target cepat"
            >
              {(['n4', 'n3', 'n2'] as JlptLevel[]).map((lv) => {
                const active = currentConfig.level === lv;
                return (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => onQuickChangeLevel(lv)}
                    aria-pressed={active}
                    className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold transition ${
                      active
                        ? 'bg-[var(--hero-cta-bg)] text-[var(--hero-cta-ink)] shadow-sm'
                        : 'text-[var(--hero-ink)] opacity-75 hover:opacity-100'
                    }`}
                  >
                    {lv.toUpperCase()}
                  </button>
                );
              })}
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-[var(--hero-chip-bg)] text-[11px] font-extrabold tabular-nums shrink-0">
            H-{savedDaysLeft}
          </span>
        </div>

        <div>
          <div className="text-[16px] font-extrabold leading-tight">
            {formatFullDateId(currentConfig.targetDate)}
          </div>
          <p className="text-[11px] text-[var(--hero-muted)] leading-snug mt-0.5">
            Target selesai Minggu ke-{plan.totalMaterialWeeks}
            {bufferWeeks > 0
              ? ` · sisa ~${bufferWeeks} mgg review`
              : ' · sesuaikan tanggal untuk waktu review'}
          </p>
        </div>

        {/* 3-Pillar Compact Tiles */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-2xl p-2.5 bg-[var(--hero-chip-bg)] space-y-1.5 min-w-0">
            <div className="text-[10px] text-[var(--hero-muted)]">Kotoba</div>
            <div className="text-[13px] font-extrabold tabular-nums leading-none whitespace-nowrap">
              {completedKotobaDays}/{plan.totalKotobaDays} Hr
            </div>
            <div className="h-1 rounded-full bg-[var(--hero-track)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--hero-accent)] transition-all duration-300"
                style={{ width: `${kotobaHeroPct}%` }}
              />
            </div>
            <div className="text-[9.5px] text-[var(--hero-muted)] tabular-nums truncate">
              {savedStats.learned.toLocaleString('id-ID')}/{savedStats.total.toLocaleString('id-ID')}
            </div>
          </div>

          <div className="rounded-2xl p-2.5 bg-[var(--hero-chip-bg)] space-y-1.5 min-w-0">
            <div className="text-[10px] text-[var(--hero-muted)]">Bunpou</div>
            <div className="text-[13px] font-extrabold tabular-nums leading-none whitespace-nowrap">
              {completedBunpouChapters}/{plan.totalBunpouChapters} Bab
            </div>
            <div className="h-1 rounded-full bg-[var(--hero-track)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--hero-accent)] transition-all duration-300"
                style={{ width: `${bunpouHeroPct}%` }}
              />
            </div>
            <div className="text-[9.5px] text-[var(--hero-muted)] tabular-nums truncate">
              {plan.totalBunpouGrammars} pola
            </div>
          </div>

          <div className="rounded-2xl p-2.5 bg-[var(--hero-chip-bg)] space-y-1.5 min-w-0">
            <div className="text-[10px] text-[var(--hero-muted)]">Simulasi</div>
            <div className="text-[13px] font-extrabold tabular-nums leading-none whitespace-nowrap">
              {levelSimCount}/{plan.totalSimPackages} Pkt
            </div>
            <div className="h-1 rounded-full bg-[var(--hero-track)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--hero-accent)] transition-all duration-300"
                style={{ width: `${simHeroPct}%` }}
              />
            </div>
            <div className="text-[9.5px] text-[var(--hero-muted)] truncate">
              selesai
            </div>
          </div>
        </div>
      </section>

      {/* 2. Segmented Pill Sub-Tab Bar */}
      <div className="p-1 rounded-full bg-subtle border border-line grid grid-cols-3 gap-1">
        {(
          [
            ['jadwal', 'Jadwal'],
            ['stat', 'Timer & Stat'],
            ['atur', 'Atur Target'],
          ] as const
        ).map(([id, label]) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`py-2 rounded-full text-xs whitespace-nowrap transition ${
                active
                  ? 'bg-surface text-ink font-bold shadow-sm'
                  : 'text-muted font-semibold hover:text-ink'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* 3A. JADWAL (Modern Agenda + Expandable 3-Bunpou Accordion) */}
      {subTab === 'jadwal' && (
        <div className="space-y-3.5">
          {/* Sleek Week Bar Card */}
          <div className="ocean-card px-2.5 py-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={weekNum <= 1}
              onClick={() => {
                setWeekNum((w) => Math.max(1, w - 1));
                setSelectedDayIdx(0);
              }}
              aria-label="Minggu sebelumnya"
              className={`w-8 h-8 rounded-full border border-line flex items-center justify-center shrink-0 transition ${
                weekNum <= 1
                  ? 'bg-subtle text-muted opacity-50'
                  : 'bg-surface text-ink active:bg-subtle'
              }`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="min-w-0 text-center flex-1">
              <div className="text-[12.5px] font-extrabold text-ink tabular-nums leading-tight">
                Minggu {plan.weekNum}/{plan.totalExamWeeks} · {plan.weekDateRange}
              </div>
              <div className="mt-1 inline-flex items-center px-2 py-0.5 rounded-full bg-subtle text-[10px] font-semibold text-muted max-w-full truncate">
                {plan.weekHeadline}
              </div>
            </div>

            <button
              type="button"
              disabled={weekNum >= plan.totalExamWeeks}
              onClick={() => {
                setWeekNum((w) => Math.min(plan.totalExamWeeks, w + 1));
                setSelectedDayIdx(0);
              }}
              aria-label="Minggu berikutnya"
              className={`w-8 h-8 rounded-full border border-line flex items-center justify-center shrink-0 transition ${
                weekNum >= plan.totalExamWeeks
                  ? 'bg-subtle text-muted opacity-50'
                  : 'bg-surface text-ink active:bg-subtle'
              }`}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Calendar-Synced 7-Day Selector Strip */}
          <div className="grid grid-cols-7 gap-1.5">
            {plan.days.map((d) => {
              const active = d.dayIdx === selectedDay.dayIdx;
              const reqTasks = d.tasks.filter((t) => !t.optional);
              const allDone =
                reqTasks.length > 0 &&
                reqTasks.every((t) => Boolean(scheduleDone[t.key]));
              const anyOptDone =
                d.type === 'free' && d.tasks.some((t) => Boolean(scheduleDone[t.key]));
              const doneVisual = allDone || anyOptDone;
              const dateNum = getDayOfMonth(d.dateIso);

              return (
                <button
                  key={d.dayIdx}
                  type="button"
                  aria-label={`${d.shortName} ${d.weekdayShort} ${dateNum}`}
                  onClick={() => setSelectedDayIdx(d.dayIdx)}
                  className={`py-2 px-0.5 rounded-[16px] flex flex-col items-center justify-center gap-0.5 transition min-w-0 ${
                    active
                      ? 'bg-navy text-navy-text shadow-sm border border-transparent'
                      : d.isToday
                        ? 'bg-surface text-ink border-2 border-primary'
                        : 'bg-surface text-ink border border-line'
                  }`}
                >
                  <span
                    className={`text-[9.5px] font-semibold leading-none whitespace-nowrap ${
                      active ? 'opacity-80' : 'text-muted'
                    }`}
                  >
                    {d.weekdayShort}
                  </span>
                  <span className="text-[15px] font-extrabold leading-tight tabular-nums">
                    {dateNum}
                  </span>
                  <div className="flex items-center gap-0.5 h-3">
                    {doneVisual ? (
                      <Check
                        className={`w-3 h-3 stroke-[3] ${
                          active ? 'text-emerald-300' : 'text-emerald-600'
                        }`}
                      />
                    ) : (
                      <>
                        <span
                          className={`text-[8.5px] font-bold leading-none ${
                            active ? 'opacity-75' : 'text-muted'
                          }`}
                        >
                          {d.shortName}
                        </span>
                        <span
                          className={`w-[4px] h-[4px] rounded-full ${getDotClass(d.type, active)}`}
                        />
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Daily Agenda Header + Progress Bar */}
          <div className="px-0.5 space-y-2 pt-0.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <h2 className="text-[14px] font-extrabold text-ink leading-tight whitespace-nowrap">
                  {selectedDay.fullName} · {selectedDay.dateLabel}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${getHeaderTagClass(
                    selectedDay.type,
                    selectedDay.isToday
                  )}`}
                >
                  {selectedDay.isToday ? 'Hari Ini' : selectedDay.tag}
                </span>
              </div>
              <span className="text-[11px] font-bold text-muted tabular-nums shrink-0">
                {selectedDay.type === 'free'
                  ? 'Opsional'
                  : `${selectedDayDoneCount}/${selectedDay.tasks.length} selesai`}
              </span>
            </div>

            {selectedDay.type !== 'free' && (
              <div className="h-1.5 rounded-full bg-subtle overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    selectedDayProgressPct >= 100 ? 'bg-emerald-500' : 'bg-primary'
                  }`}
                  style={{ width: `${selectedDayProgressPct}%` }}
                />
              </div>
            )}

            {selectedDay.type === 'free' && (
              <div className="rounded-2xl bg-subtle border border-line px-3.5 py-2 text-[11px] text-muted leading-snug">
                Hari bebas — boleh istirahat penuh atau pilih latihan ringan di bawah.
              </div>
            )}
          </div>

          {/* Distinct Elevated Task Cards */}
          <div className="space-y-2.5">
            {selectedDay.tasks.map((task) => {
              const checked = Boolean(scheduleDone[task.key]);
              const { Icon, iconTextClass } = getTaskVisual(task);
              const hasBunpouPanel = Boolean(task.bunpouItems && task.bunpouItems.length > 0);
              const isBunpouExpanded = Boolean(expandedBunpouKeys[task.key]);
              const bunpouItems = task.bunpouItems || [];
              const bunpouSubIds = bunpouItems.map((b) => `g${b.grammarId}`);
              const bunpouDoneCount = bunpouItems.filter((b) =>
                Boolean(scheduleDone[`${task.key}_g${b.grammarId}`])
              ).length;

              const sessionSplits = task.wordRange
                ? splitRangeIntoSessions(
                    task.wordRange.start,
                    task.wordRange.end,
                    reminderSessions
                  )
                : null;
              const showSplitGrid = Boolean(sessionSplits && sessionSplits.length >= 2);
              const allSlotIds = sessionSplits ? sessionSplits.map((s) => s.id) : undefined;
              const singleSessionInfo =
                sessionSplits && sessionSplits.length === 1 ? sessionSplits[0] : null;
              const kotobaDayNum = task.action.kind === 'kotoba' ? task.action.day : null;
              const totalRangeLearned =
                kotobaDayNum !== null && task.wordRange
                  ? getRangeLearnedCount(kotobaDayNum, task.wordRange.start, task.wordRange.end)
                  : 0;
              const totalRangeWords = task.wordRange
                ? task.wordRange.end - task.wordRange.start + 1
                : 0;

              return (
                <article key={task.key} className="ocean-card overflow-hidden">
                  <div className="p-3.5 space-y-3">
                    <div className="flex items-start gap-3">
                      {/* Clear Circular Checkbox */}
                      <button
                        type="button"
                        onClick={() =>
                          onToggleScheduleTask(
                            task.key,
                            hasBunpouPanel ? bunpouSubIds : allSlotIds
                          )
                        }
                        aria-label={`Tandai ${task.title}`}
                        aria-pressed={checked}
                        className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition active:scale-95 ${
                          checked
                            ? 'bg-emerald-600 border-[1.75px] border-emerald-600 text-white shadow-sm'
                            : isDark
                              ? 'bg-transparent border-[1.75px] border-slate-500'
                              : 'bg-transparent border-[1.75px] border-slate-300'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </button>

                      {/* Title & Dynamic Subtitle */}
                      {hasBunpouPanel ? (
                        <button
                          type="button"
                          onClick={() => toggleBunpouExpand(task.key)}
                          aria-expanded={isBunpouExpanded}
                          className="flex-1 min-w-0 text-left"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Icon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                checked ? 'text-muted' : iconTextClass
                              }`}
                              strokeWidth={2.2}
                            />
                            <div
                              className={`text-[13.5px] font-extrabold leading-snug truncate ${
                                checked ? 'line-through text-muted' : 'text-ink'
                              }`}
                            >
                              {task.title}
                            </div>
                          </div>
                          <p className="text-[11px] text-muted leading-snug mt-0.5 tabular-nums">
                            {bunpouItems.length} pola · {bunpouDoneCount}/{bunpouItems.length} selesai
                          </p>
                        </button>
                      ) : (
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Icon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                checked ? 'text-muted' : iconTextClass
                              }`}
                              strokeWidth={2.2}
                            />
                            <div
                              className={`text-[13.5px] font-extrabold leading-snug truncate ${
                                checked ? 'line-through text-muted' : 'text-ink'
                              }`}
                            >
                              {task.title}
                            </div>
                          </div>
                          <p className="text-[11px] text-muted leading-snug mt-0.5 tabular-nums">
                            {kotobaDayNum !== null && task.wordRange
                              ? singleSessionInfo
                                ? `${totalRangeLearned}/${totalRangeWords} hafal · jam ${singleSessionInfo.time}`
                                : `${totalRangeLearned}/${totalRangeWords} hafal · ketuk sesi di bawah`
                              : task.subtitle}
                          </p>
                        </div>
                      )}

                      {/* Right Control: Expand Pill for Bunpou, Action Pill for others */}
                      {hasBunpouPanel ? (
                        <button
                          type="button"
                          onClick={() => toggleBunpouExpand(task.key)}
                          aria-expanded={isBunpouExpanded}
                          aria-label={
                            isBunpouExpanded
                              ? `Tutup daftar ${task.title}`
                              : `Buka daftar ${task.title}`
                          }
                          className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition active:scale-95 ${
                            isBunpouExpanded
                              ? 'bg-navy text-navy-text'
                              : checked
                                ? 'bg-subtle text-muted'
                                : 'bg-primary-soft text-accent'
                          }`}
                        >
                          <span>{bunpouItems.length} pola</span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 transition-transform duration-200 ${
                              isBunpouExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              singleSessionInfo &&
                              task.action.kind === 'kotoba' &&
                              task.action.range
                            ) {
                              onExecuteScheduleAction({
                                ...task.action,
                                range: {
                                  ...task.action.range,
                                  time: singleSessionInfo.time,
                                },
                              });
                            } else {
                              onExecuteScheduleAction(task.action);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition active:scale-95 ${
                            checked
                              ? 'bg-subtle text-muted'
                              : task.action.kind === 'flashcard-part' ||
                                  task.action.kind === 'simulasi'
                                ? 'bg-navy text-navy-text'
                                : 'bg-primary-soft text-accent'
                          }`}
                        >
                          <span>{task.actionLabel}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {/* Kotoba Split Session Mini-Cards with Live Learned Bars */}
                    {showSplitGrid && sessionSplits && allSlotIds && (
                      <div
                        className={`grid gap-2 ${
                          sessionSplits.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
                        }`}
                      >
                        {sessionSplits.map((slot) => {
                          const slotKey = `${task.key}_${slot.id}`;
                          const slotDone = Boolean(scheduleDone[slotKey]);
                          const learnedInSlot =
                            kotobaDayNum !== null
                              ? getRangeLearnedCount(kotobaDayNum, slot.start, slot.end)
                              : 0;
                          const slotPct =
                            slot.count > 0
                              ? Math.min(100, Math.round((learnedInSlot / slot.count) * 100))
                              : 0;
                          return (
                            <div
                              key={slot.id}
                              className={`relative rounded-[14px] border overflow-hidden transition ${
                                slotDone
                                  ? isDark
                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                                    : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                  : 'bg-subtle border-line text-ink'
                              }`}
                            >
                              <button
                                type="button"
                                aria-label={`Buka sesi ${slot.label} ${slot.start}–${slot.end} (${slot.count} kata)`}
                                onClick={() =>
                                  onExecuteScheduleAction({
                                    kind: 'kotoba',
                                    day: kotobaDayNum ?? 1,
                                    range: {
                                      start: slot.start,
                                      end: slot.end,
                                      label: `Sesi ${slot.label}`,
                                      time: slot.time,
                                      taskKey: task.key,
                                      slotId: slot.id,
                                      allSlotIds,
                                    },
                                  })
                                }
                                className="w-full px-2.5 pt-2.5 pb-2 text-left active:opacity-80 transition space-y-1.5"
                              >
                                <div className="pr-5 text-[11px] font-bold leading-none truncate">
                                  {slot.label}
                                </div>
                                <div className="text-[13px] font-extrabold tabular-nums leading-none">
                                  {learnedInSlot}
                                  <span className="text-[10px] font-semibold opacity-70">
                                    /{slot.count}
                                  </span>
                                </div>
                                <div className="h-1 rounded-full bg-surface overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all duration-300 ${
                                      slotDone || slotPct >= 100
                                        ? 'bg-emerald-500'
                                        : 'bg-primary'
                                    }`}
                                    style={{ width: `${slotDone ? 100 : slotPct}%` }}
                                  />
                                </div>
                                <div className="text-[9px] tabular-nums opacity-75 leading-none whitespace-nowrap">
                                  {slot.start}–{slot.end} · {slot.time}
                                </div>
                              </button>

                              <button
                                type="button"
                                aria-label={`Tandai sesi ${slot.label} ${slot.start}–${slot.end}`}
                                aria-pressed={slotDone}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleKotobaSession(task.key, slot.id, allSlotIds);
                                }}
                                className={`absolute top-2 right-2 w-[18px] h-[18px] rounded-full flex items-center justify-center transition ${
                                  slotDone
                                    ? 'bg-emerald-600 border-[1.5px] border-emerald-600 text-white'
                                    : isDark
                                      ? 'bg-surface border-[1.5px] border-slate-500'
                                      : 'bg-surface border-[1.5px] border-slate-300'
                                }`}
                              >
                                {slotDone && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Expandable Bunpou List Panel */}
                  {hasBunpouPanel && isBunpouExpanded && (
                    <div className="border-t border-line bg-subtle">
                      <div className="px-3.5 py-2 flex items-center justify-between gap-2 border-b border-line">
                        <span className="text-[10.5px] font-bold uppercase tracking-wider text-muted">
                          Daftar pola hari ini
                        </span>
                        <span className="text-[10.5px] text-muted">
                          Ketuk pola untuk pelajari
                        </span>
                      </div>
                      <div className="divide-y divide-line">
                        {bunpouItems.map((item) => {
                          const subId = `g${item.grammarId}`;
                          const itemDone = Boolean(scheduleDone[`${task.key}_${subId}`]);
                          return (
                            <div
                              key={item.grammarId}
                              className="flex items-center gap-2 pr-2.5"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  onExecuteScheduleAction({
                                    kind: 'bunpou-chapter',
                                    chapterNum: item.chapterNum,
                                    grammarId: item.grammarId,
                                    scopedGrammarIds: bunpouItems.map((b) => b.grammarId),
                                    scopeLabel: task.title,
                                    taskKey: task.key,
                                  })
                                }
                                className="flex-1 min-w-0 px-3.5 py-3 flex items-center gap-2.5 text-left active:bg-surface transition"
                              >
                                <span
                                  className={`w-7 h-7 rounded-xl text-[11px] font-extrabold tabular-nums flex items-center justify-center shrink-0 transition ${
                                    itemDone
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-surface border border-line text-accent'
                                  }`}
                                >
                                  {itemDone ? (
                                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                                  ) : (
                                    `#${item.orderNum}`
                                  )}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div
                                    className={`text-[13.5px] font-extrabold leading-snug truncate ${
                                      itemDone ? 'line-through text-muted' : 'text-ink'
                                    }`}
                                  >
                                    {item.title}
                                  </div>
                                  <div className="text-[11px] text-muted truncate mt-0.5">
                                    {item.meaning || 'Pelajari penjelasan & contoh kalimat'}
                                  </div>
                                </div>
                              </button>

                              <button
                                type="button"
                                aria-label={`Tandai pola ${item.title}`}
                                aria-pressed={itemDone}
                                onClick={() =>
                                  onToggleKotobaSession(task.key, subId, bunpouSubIds)
                                }
                                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition active:scale-95 ${
                                  itemDone
                                    ? 'bg-emerald-600 border-[1.75px] border-emerald-600 text-white'
                                    : isDark
                                      ? 'bg-surface border-[1.75px] border-slate-500'
                                      : 'bg-surface border-[1.75px] border-slate-300'
                                }`}
                              >
                                {itemDone && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                              </button>
                              <ChevronRight className="w-4 h-4 text-muted shrink-0 pointer-events-none" />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {/* Collapsible Ringkasan Minggu Card */}
          <section className="ocean-card overflow-hidden">
            <button
              type="button"
              onClick={() => setWeekSummaryOpen((v) => !v)}
              aria-expanded={weekSummaryOpen}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left"
            >
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted">
                Ringkasan Minggu {plan.weekNum}
              </h3>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent">
                <span>{weekSummaryOpen ? 'Tutup' : 'Lihat 7 hari'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                    weekSummaryOpen ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </button>
            {weekSummaryOpen && (
              <div className="divide-y divide-line border-t border-line">
                {plan.days.map((d) => {
                  const active = d.dayIdx === selectedDay.dayIdx;
                  const reqTasks = d.tasks.filter((t) => !t.optional);
                  const doneCount = reqTasks.filter((t) =>
                    Boolean(scheduleDone[t.key])
                  ).length;
                  const isComplete = reqTasks.length > 0 && doneCount === reqTasks.length;

                  return (
                    <button
                      key={d.dayIdx}
                      type="button"
                      onClick={() => setSelectedDayIdx(d.dayIdx)}
                      className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-2 transition ${
                        active ? 'bg-primary-soft' : 'active:bg-subtle'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${getDotClass(
                            d.type,
                            false
                          )}`}
                        />
                        <span className="text-xs font-extrabold text-ink w-5 shrink-0">
                          {d.shortName}
                        </span>
                        <span className="text-[10.5px] text-muted w-7 shrink-0">
                          {d.weekdayShort}
                        </span>
                        <span className="text-[11px] text-muted truncate">
                          {d.summary}
                        </span>
                      </div>
                      <span className="text-[10.5px] font-bold text-muted tabular-nums shrink-0">
                        {d.type === 'free'
                          ? 'Bebas'
                          : isComplete
                            ? 'Selesai'
                            : `${doneCount}/${reqTasks.length}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Compact 3-Tile Peta Selesai */}
          <div className="grid grid-cols-3 gap-2">
            <div className="ocean-card px-3 py-2.5 text-center space-y-0.5">
              <div className="text-[10px] font-semibold text-muted">Bunpou</div>
              <div className="text-[12px] font-extrabold text-ink tabular-nums">
                Mgg 1–{plan.totalBunpouWeeks}
              </div>
              <div className="text-[9.5px] text-muted tabular-nums">
                {plan.totalBunpouChapters} Bab
              </div>
            </div>
            <div className="ocean-card px-3 py-2.5 text-center space-y-0.5">
              <div className="text-[10px] font-semibold text-muted">Kotoba</div>
              <div className="text-[12px] font-extrabold text-ink tabular-nums">
                Mgg 1–{plan.totalKotobaWeeks}
              </div>
              <div className="text-[9.5px] text-muted tabular-nums">
                {plan.totalKotobaDays} Hari
              </div>
            </div>
            <div className="ocean-card px-3 py-2.5 text-center space-y-0.5">
              <div className="text-[10px] font-semibold text-muted">Review</div>
              <div className="text-[12px] font-extrabold text-ink tabular-nums">
                {bufferWeeks > 0
                  ? `Mgg ${plan.totalMaterialWeeks + 1}–${plan.totalExamWeeks}`
                  : 'Di sela'}
              </div>
              <div className="text-[9.5px] text-muted tabular-nums">
                {plan.totalSimPackages} Pkt
              </div>
            </div>
          </div>
          <p className="text-[11px] text-muted px-1 leading-snug">
            Hari tanpa soal manual (mis. N2 Hari 21–35) otomatis memakai Latihan Otomatis 20 soal.
          </p>
        </div>
      )}

      {/* 3B. TIMER & STAT */}
      {subTab === 'stat' && (
        <div className="space-y-3.5">
          {/* Circular SVG Timer Card */}
          <section className="ocean-card p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-ink">Timer Belajar</h2>
              <div className="p-0.5 rounded-full bg-subtle border border-line flex items-center shrink-0">
                {(
                  [
                    ['countdown', 'Hitung Mundur'],
                    ['stopwatch', 'Stopwatch'],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => timer.setMode(m)}
                    className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold whitespace-nowrap transition ${
                      timer.mode === m
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-muted'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Session Tag Pills */}
            <div className="flex flex-wrap gap-1.5">
              {timerTagOptions.map((opt) => {
                const active = activeTimerTag === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => timer.setTag(opt.id)}
                    className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold border whitespace-nowrap transition ${
                      active
                        ? 'bg-navy text-navy-text border-navy'
                        : 'bg-surface text-muted border-line'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Circular SVG Timer Ring */}
            <div className="py-1 flex justify-center">
              <div className="relative w-[168px] h-[168px]">
                <svg
                  viewBox="0 0 180 180"
                  className="w-full h-full -rotate-90"
                  aria-hidden="true"
                >
                  <circle
                    cx="90"
                    cy="90"
                    r={timerRingR}
                    fill="none"
                    stroke="var(--bg-subtle)"
                    strokeWidth="9"
                  />
                  <circle
                    cx="90"
                    cy="90"
                    r={timerRingR}
                    fill="none"
                    stroke="var(--primary)"
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={timerRingC}
                    strokeDashoffset={timerRingOffset}
                    className="transition-all duration-300"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <div className="text-[38px] font-extrabold tabular-nums tracking-tight text-ink leading-none">
                    {formatClock(timerDisplaySec)}
                  </div>
                  <div className="text-[11px] font-medium text-muted mt-1">
                    {timerStatusText}
                  </div>
                </div>
              </div>
            </div>

            {timer.mode === 'countdown' && (
              <div className="flex items-center justify-center gap-1.5 flex-wrap">
                {[10, 15, 20, 25, 30].map((min) => {
                  const active = timer.presetMin === min;
                  return (
                    <button
                      key={min}
                      type="button"
                      disabled={timer.running}
                      onClick={() => timer.setPresetMin(min)}
                      className={`px-3 py-1 rounded-full text-xs font-bold tabular-nums border transition disabled:opacity-50 ${
                        active
                          ? 'bg-primary-soft text-accent border-primary'
                          : 'bg-surface text-muted border-line'
                      }`}
                    >
                      {min}m
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 pt-0.5">
              <button
                type="button"
                onClick={timer.toggleStartPause}
                className="py-2.5 px-2 rounded-full bg-navy text-navy-text text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
              >
                {timer.running ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>Jeda</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>Mulai</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={timer.reset}
                className="py-2.5 px-2 rounded-full bg-surface border border-line text-ink text-xs font-bold flex items-center justify-center gap-1.5 active:bg-subtle transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                disabled={timer.elapsedSec < 1}
                onClick={timer.saveNow}
                className="py-2.5 px-2 rounded-full bg-surface border border-line text-ink text-xs font-bold flex items-center justify-center gap-1.5 active:bg-subtle transition disabled:opacity-45"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan</span>
              </button>
            </div>
          </section>

          {/* 2x2 Bento Stat Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="ocean-card p-3.5 space-y-2">
              <div className="flex items-center gap-2">
                <span
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                    isDark ? 'bg-amber-500/15 text-amber-300' : 'bg-amber-50 text-amber-600'
                  }`}
                >
                  <Flame className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-semibold text-muted leading-tight">
                  Streak Belajar
                </span>
              </div>
              <div className="text-[22px] font-extrabold text-ink tabular-nums leading-tight">
                {streakDays}{' '}
                <span className="text-xs font-semibold text-muted">hari</span>
              </div>
              <div className="text-[10.5px] text-muted">aktif beruntun</div>
            </div>

            <div className="ocean-card p-3.5 space-y-2">
              <div className="flex items-center gap-2">
                <span
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                    isDark ? 'bg-sky-500/15 text-sky-300' : 'bg-sky-50 text-sky-600'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-semibold text-muted leading-tight">
                  Waktu Belajar
                </span>
              </div>
              <div className="text-[22px] font-extrabold text-ink tabular-nums leading-tight">
                {todayMinLabel}
              </div>
              <div className="text-[10.5px] text-muted tabular-nums">
                7 hari: {week7Min} mnt
              </div>
            </div>

            <div className="ocean-card p-3.5 space-y-2">
              <div className="flex items-center gap-2">
                <span
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                    isDark ? 'bg-emerald-500/15 text-emerald-300' : 'bg-emerald-50 text-emerald-600'
                  }`}
                >
                  <BookOpen className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-semibold text-muted leading-tight">
                  Kotoba Hari Ini
                </span>
              </div>
              <div className="text-[22px] font-extrabold text-ink tabular-nums leading-tight">
                {todayLearnedCount}
                <span className="text-xs font-semibold text-muted">/{totalSessionWords}</span>
              </div>
              <div className="text-[10.5px] text-muted tabular-nums">
                total {savedStats.learned.toLocaleString('id-ID')} kata
              </div>
            </div>

            <div className="ocean-card p-3.5 space-y-2">
              <div className="flex items-center gap-2">
                <span
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                    isDark ? 'bg-violet-500/15 text-violet-300' : 'bg-violet-50 text-violet-600'
                  }`}
                >
                  <Trophy className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-semibold text-muted leading-tight">
                  Rata-rata Ujian
                </span>
              </div>
              <div className="text-[22px] font-extrabold text-ink tabular-nums leading-tight">
                {avgSimScore !== null ? `${avgSimScore}%` : '—'}
              </div>
              <div className="text-[10.5px] text-muted tabular-nums">
                {levelSimAttempts.length} ujian {currentConfig.level.toUpperCase()}
              </div>
            </div>
          </div>

          {/* Calendar-Aligned Weekly & Monthly Statistics Card */}
          {(() => {
            const dailyGoalVal = chartMetric === 'kotoba' ? totalSessionWords : 30;
            const unitShort = chartMetric === 'kotoba' ? 'kata' : 'mnt';
            const periodDays = statRange === 'mingguan' ? calWeekDays : calMonthData.realDays;
            const periodTotal = periodDays.reduce(
              (acc, d) => acc + (chartMetric === 'kotoba' ? d.words : d.minutes),
              0
            );
            const activeDaysCount = periodDays.filter(
              (d) => d.words > 0 || d.seconds > 0 || d.quizzes > 0
            ).length;
            const elapsedDaysCount = periodDays.filter((d) => !d.isFuture).length;
            const avgPerActive =
              activeDaysCount > 0 ? Math.round(periodTotal / activeDaysCount) : 0;

            const weekChartMax = Math.max(
              dailyGoalVal,
              ...calWeekDays.map((d) => (chartMetric === 'kotoba' ? d.words : d.minutes)),
              1
            );
            const targetBarBottomPx = Math.round((dailyGoalVal / weekChartMax) * 76) + 32;

            const bestMonthDay = calMonthData.realDays.reduce<{
              iso: string;
              val: number;
            } | null>((best, d) => {
              const v = chartMetric === 'kotoba' ? d.words : d.minutes;
              if (v <= 0 || !d.iso) return best;
              if (!best || v > best.val) return { iso: d.iso, val: v };
              return best;
            }, null);

            const selWords = dailyLearned[selectedStatDate] || 0;
            const selSec = studySecondsByDate[selectedStatDate] || 0;
            const selMinLabel =
              selSec === 0 ? '0 mnt' : selSec < 60 ? '<1 mnt' : `${Math.round(selSec / 60)} mnt`;
            const selQuizzes = quizCountByDate[selectedStatDate] || 0;
            const hasSelActivity = selWords > 0 || selSec > 0 || selQuizzes > 0;

            const getHeatClass = (val: number, isFuture: boolean) => {
              if (val <= 0) {
                return `bg-subtle text-muted ${isFuture ? 'opacity-40' : ''}`;
              }
              const ratio = val / Math.max(1, dailyGoalVal);
              if (ratio >= 1) {
                return 'bg-primary text-white font-extrabold';
              }
              if (ratio >= 0.4) {
                return isDark
                  ? 'bg-sky-600/60 text-white font-bold'
                  : 'bg-sky-300 text-sky-950 font-bold';
              }
              return isDark
                ? 'bg-sky-900/40 text-sky-200 font-semibold'
                : 'bg-sky-100 text-sky-900 font-semibold';
            };

            return (
              <section className="ocean-card p-4 space-y-3.5">
                {/* Header + Mingguan/Bulanan Switcher */}
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-ink">Statistik Belajar</h3>
                  <div className="p-0.5 rounded-full bg-subtle border border-line flex items-center shrink-0">
                    {(
                      [
                        ['mingguan', 'Mingguan'],
                        ['bulanan', 'Bulanan'],
                      ] as const
                    ).map(([rng, label]) => (
                      <button
                        key={rng}
                        type="button"
                        onClick={() => setStatRange(rng)}
                        className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold whitespace-nowrap transition ${
                          statRange === rng
                            ? 'bg-surface text-ink shadow-sm'
                            : 'text-muted hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Period Navigator + Metric Switcher */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        statRange === 'mingguan'
                          ? setStatWeekOffset((o) => o - 1)
                          : setStatMonthOffset((o) => o - 1)
                      }
                      aria-label={
                        statRange === 'mingguan' ? 'Minggu sebelumnya' : 'Bulan sebelumnya'
                      }
                      className="w-7 h-7 rounded-full border border-line bg-surface flex items-center justify-center text-ink shrink-0 active:bg-subtle"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[12px] font-extrabold text-ink tabular-nums px-1 truncate">
                      {statRange === 'mingguan' ? calWeekRangeLabel : calMonthData.label}
                    </span>
                    <button
                      type="button"
                      disabled={statRange === 'mingguan' ? statWeekOffset >= 0 : statMonthOffset >= 0}
                      onClick={() =>
                        statRange === 'mingguan'
                          ? setStatWeekOffset((o) => Math.min(0, o + 1))
                          : setStatMonthOffset((o) => Math.min(0, o + 1))
                      }
                      aria-label={
                        statRange === 'mingguan' ? 'Minggu berikutnya' : 'Bulan berikutnya'
                      }
                      className="w-7 h-7 rounded-full border border-line bg-surface flex items-center justify-center text-ink shrink-0 active:bg-subtle disabled:opacity-40"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="p-0.5 rounded-full bg-subtle border border-line flex items-center shrink-0">
                    {(
                      [
                        ['kotoba', 'Kotoba'],
                        ['menit', 'Menit'],
                      ] as const
                    ).map(([m, label]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setChartMetric(m)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition ${
                          chartMetric === m ? 'bg-surface text-ink shadow-sm' : 'text-muted'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3-Tile Period KPI Strip */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-2xl bg-subtle px-2.5 py-2 text-center">
                    <div className="text-[9.5px] font-semibold text-muted">Total</div>
                    <div className="text-[12.5px] font-extrabold text-ink tabular-nums mt-0.5 whitespace-nowrap">
                      {periodTotal.toLocaleString('id-ID')} {unitShort}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-subtle px-2.5 py-2 text-center">
                    <div className="text-[9.5px] font-semibold text-muted">Hari Aktif</div>
                    <div className="text-[12.5px] font-extrabold text-ink tabular-nums mt-0.5 whitespace-nowrap">
                      {activeDaysCount}/{Math.max(1, elapsedDaysCount)} hr
                    </div>
                  </div>
                  <div className="rounded-2xl bg-subtle px-2.5 py-2 text-center">
                    <div className="text-[9.5px] font-semibold text-muted">Rata-rata</div>
                    <div className="text-[12.5px] font-extrabold text-ink tabular-nums mt-0.5 whitespace-nowrap">
                      {avgPerActive} {unitShort}/hr
                    </div>
                  </div>
                </div>

                {/* Weekly Calendar Bar Chart (Mon–Sun) */}
                {statRange === 'mingguan' && (
                  <div className="space-y-1.5 pt-2">
                    <div className="relative h-[136px]">
                      {/* Dashed Target Reference Line */}
                      <div
                        className="absolute left-0 right-0 border-t border-dashed border-line pointer-events-none z-0"
                        style={{ bottom: `${targetBarBottomPx}px` }}
                      >
                        <span className="absolute right-0 -top-[16px] text-[9px] font-bold text-muted bg-surface px-1 tabular-nums leading-tight">
                          Target {dailyGoalVal}
                        </span>
                      </div>

                      <div className="h-full grid grid-cols-7 gap-1.5 items-end relative z-[1]">
                        {calWeekDays.map((d) => {
                          const val = chartMetric === 'kotoba' ? d.words : d.minutes;
                          const isSelected = selectedStatDate === d.iso;
                          const hitGoal = val >= dailyGoalVal && val > 0;
                          const barPx =
                            val > 0 ? Math.max(10, Math.round((val / weekChartMax) * 76)) : 4;
                          return (
                            <button
                              key={d.iso}
                              type="button"
                              onClick={() => setSelectedStatDate(d.iso)}
                              aria-label={`${d.weekday} ${d.dayNum}: ${val} ${unitShort}`}
                              className="flex flex-col items-center justify-end gap-1 h-full min-w-0 group"
                            >
                              <span
                                className={`text-[9.5px] tabular-nums leading-none ${
                                  val > 0
                                    ? d.isToday || isSelected
                                      ? 'font-extrabold text-ink'
                                      : 'font-semibold text-muted'
                                    : 'text-muted opacity-50'
                                }`}
                              >
                                {val > 0 ? val : '–'}
                              </span>
                              <div className="h-[80px] w-full flex items-end justify-center">
                                <div
                                  className={`w-[22px] transition-all duration-300 ${
                                    val > 0
                                      ? `rounded-t-xl rounded-b-[4px] ${
                                          hitGoal
                                            ? 'bg-emerald-500'
                                            : d.isToday || isSelected
                                              ? 'bg-primary'
                                              : isDark
                                                ? 'bg-sky-600/70'
                                                : 'bg-sky-300'
                                        }`
                                      : `rounded-full bg-line ${d.isFuture ? 'opacity-40' : ''}`
                                  }`}
                                  style={{ height: `${barPx}px` }}
                                />
                              </div>
                              <div
                                className={`h-[28px] px-1.5 rounded-lg flex flex-col items-center justify-center leading-none transition ${
                                  isSelected
                                    ? 'bg-navy text-navy-text'
                                    : d.isToday
                                      ? 'bg-primary-soft text-accent'
                                      : 'text-muted'
                                }`}
                              >
                                <span className="text-[9.5px] font-bold">{d.weekday}</span>
                                <span className="text-[9px] tabular-nums mt-0.5 opacity-85">
                                  {d.dayNum}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Monthly Calendar Heatmap Grid */}
                {statRange === 'bulanan' && (
                  <div className="space-y-2.5 pt-0.5">
                    <div className="grid grid-cols-7 gap-1.5 text-center">
                      {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((w) => (
                        <span
                          key={w}
                          className="text-[9.5px] font-bold text-muted uppercase tracking-wide"
                        >
                          {w}
                        </span>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-1.5">
                      {calMonthData.cells.map((c, idx) => {
                        if (!c.iso || c.dayNum === null) {
                          return <div key={`empty-${idx}`} className="aspect-square" />;
                        }
                        const val = chartMetric === 'kotoba' ? c.words : c.minutes;
                        const isSelected = selectedStatDate === c.iso;
                        return (
                          <button
                            key={c.iso}
                            type="button"
                            onClick={() => c.iso && setSelectedStatDate(c.iso)}
                            aria-label={`${c.dayNum} ${calMonthData.label}: ${c.words} kata, ${c.minutes} menit`}
                            className={`aspect-square rounded-[11px] flex flex-col items-center justify-center relative text-[11px] tabular-nums transition active:scale-95 ${getHeatClass(
                              val,
                              c.isFuture
                            )} ${
                              isSelected
                                ? 'ring-2 ring-navy ring-offset-1 ring-offset-surface'
                                : c.isToday
                                  ? 'ring-2 ring-primary'
                                  : ''
                            }`}
                          >
                            <span className="leading-none">{c.dayNum}</span>
                            {c.quizzes > 0 && (
                              <span
                                className={`w-1 h-1 rounded-full absolute bottom-1 ${
                                  val >= dailyGoalVal && val > 0 ? 'bg-white' : 'bg-amber-500'
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] text-muted pt-0.5 flex-wrap">
                      <div className="flex items-center gap-1">
                        <span>Kurang</span>
                        <span className="w-3 h-3 rounded-[4px] bg-subtle border border-line" />
                        <span
                          className={`w-3 h-3 rounded-[4px] ${
                            isDark ? 'bg-sky-900/40' : 'bg-sky-100'
                          }`}
                        />
                        <span
                          className={`w-3 h-3 rounded-[4px] ${
                            isDark ? 'bg-sky-600/60' : 'bg-sky-300'
                          }`}
                        />
                        <span className="w-3 h-3 rounded-[4px] bg-primary" />
                        <span>Target</span>
                      </div>
                      {bestMonthDay && (
                        <span className="tabular-nums">
                          Terbaik: {formatWeekdayDateShortId(bestMonthDay.iso)} ·{' '}
                          <strong className="text-ink">
                            {bestMonthDay.val} {unitShort}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Interactive Selected Date Detail Strip */}
                <div className="rounded-2xl bg-subtle border border-line px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[11.5px] font-extrabold text-ink whitespace-nowrap">
                      {formatWeekdayDateShortId(selectedStatDate)}
                    </span>
                    {selectedStatDate === todayIso && (
                      <span className="px-1.5 py-0.5 rounded-full bg-primary-soft text-accent text-[9.5px] font-bold">
                        Hari Ini
                      </span>
                    )}
                  </div>
                  {hasSelActivity ? (
                    <div className="flex items-center gap-2 text-[11px] font-bold text-ink tabular-nums">
                      <span>{selWords} kata</span>
                      <span className="text-muted">·</span>
                      <span>{selMinLabel}</span>
                      <span className="text-muted">·</span>
                      <span>{selQuizzes} simulasi</span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-muted">Belum ada aktivitas</span>
                  )}
                </div>
              </section>
            );
          })()}

          {/* Material Progress Breakdown */}
          <section className="ocean-card p-4 space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted">
              Progres Materi JLPT {currentConfig.level.toUpperCase()}
            </h3>
            <div className="space-y-3">
              {[
                {
                  label: 'Kotoba',
                  val: savedStats.learned,
                  max: savedStats.total,
                  unit: 'kata',
                  barClass: 'bg-primary',
                },
                {
                  label: 'Flashcard Dikuasai (SRS)',
                  val: targetFlashcardMastered,
                  max: savedStats.total,
                  unit: 'kata',
                  barClass: 'bg-emerald-600',
                },
                {
                  label: 'Bunpou',
                  val: completedBunpouChapters,
                  max: plan.totalBunpouChapters,
                  unit: 'Bab',
                  barClass: 'bg-navy',
                },
                {
                  label: 'Simulasi',
                  val: levelSimCount,
                  max: plan.totalSimPackages,
                  unit: 'Paket',
                  barClass: 'bg-amber-500',
                },
              ].map((row) => {
                const pct =
                  row.max > 0 ? Math.min(100, Math.round((row.val / row.max) * 100)) : 0;
                return (
                  <div key={row.label} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                      <span className="font-bold text-ink">{row.label}</span>
                      <span className="text-muted">
                        {row.val.toLocaleString('id-ID')}/{row.max.toLocaleString('id-ID')}{' '}
                        {row.unit} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-subtle overflow-hidden">
                      <div
                        className={`h-full rounded-full ${row.barClass} transition-all duration-300`}
                        style={{ width: `${row.val > 0 ? Math.max(4, pct) : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* 3C. ATUR TARGET */}
      {subTab === 'atur' && (
        <div className="space-y-4">
          {/* Level Target Selector */}
          <section className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted px-1">
              Pilih Level Target
            </h2>
            <div className="grid grid-cols-3 gap-2">
              {(['n4', 'n3', 'n2'] as JlptLevel[]).map((lv) => {
                const active = level === lv;
                const lvStats = wordStatsByLevel[lv] || { total: 0, learned: 0 };
                return (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => {
                      setLevel(lv);
                      setCustomPace(null);
                    }}
                    className={`p-3 rounded-[18px] border text-left transition ${
                      active
                        ? 'bg-navy text-navy-text border-navy'
                        : 'bg-surface text-ink border-line'
                    }`}
                  >
                    <div className="text-sm font-extrabold">{lv.toUpperCase()}</div>
                    <div
                      className={`text-[10.5px] tabular-nums mt-0.5 ${
                        active ? 'opacity-80' : 'text-muted'
                      }`}
                    >
                      {lvStats.learned.toLocaleString('id-ID')}/
                      {lvStats.total.toLocaleString('id-ID')}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Sesi Ujian JLPT */}
          <section className="space-y-2">
            <div className="flex items-baseline justify-between gap-2 px-1">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
                Sesi Ujian JLPT
              </h2>
              <span className="text-[11px] text-muted">Minggu ke-1 Jul &amp; Des</span>
            </div>

            <div className="ocean-card divide-y divide-line overflow-hidden">
              {sessions.map((s) => {
                const selected = sessionType === s.sessionType && targetDate === s.dateStr;
                return (
                  <button
                    key={s.dateStr}
                    type="button"
                    onClick={() => selectSession(s.sessionType, s.dateStr)}
                    className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition ${
                      selected ? 'bg-primary-soft' : 'active:bg-subtle'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-4 h-4 rounded-full border-[1.5px] flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-primary border-primary text-white'
                            : 'border-slate-300'
                        }`}
                      >
                        {selected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-ink">{s.label}</div>
                        <div className="text-[11px] text-muted">{s.formattedFull}</div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-subtle text-[10.5px] font-bold text-muted tabular-nums shrink-0">
                      H-{s.daysLeft}
                    </span>
                  </button>
                );
              })}

              <div className={sessionType === 'custom' ? 'bg-primary-soft' : ''}>
                <button
                  type="button"
                  onClick={() => setSessionType('custom')}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left"
                >
                  <span className="text-xs font-bold text-ink">
                    Atur Tanggal Sendiri (Custom)
                  </span>
                  <ChevronRight className="w-4 h-4 text-muted" />
                </button>
                {sessionType === 'custom' && (
                  <div className="px-4 pb-3">
                    <input
                      type="date"
                      value={targetDate}
                      min={todayIso}
                      onChange={(e) => {
                        if (e.target.value) {
                          setTargetDate(e.target.value);
                          setCustomPace(null);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-line bg-surface text-ink text-xs font-semibold"
                    />
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Tanggal Mulai Jadwal */}
          <section className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted px-1">
              Tanggal Mulai Jadwal
            </h2>
            <div className="ocean-card p-4 space-y-2.5">
              <div className="text-xs text-muted">
                Hari 1 (H1) dimulai{' '}
                <strong className="text-ink">{formatFullDateId(startDate)}</strong>
              </div>
              <input
                type="date"
                aria-label="Tanggal mulai jadwal"
                value={startDate}
                onChange={(e) => {
                  if (e.target.value) setStartDate(e.target.value);
                }}
                className="w-full px-3 py-2 rounded-xl border border-line bg-subtle text-ink text-xs font-semibold"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStartDate(todayIso)}
                  className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold border transition ${
                    startDate === todayIso
                      ? 'bg-navy text-navy-text border-navy'
                      : 'bg-surface text-ink border-line'
                  }`}
                >
                  Mulai Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => setStartDate(nextMondayIso)}
                  className={`px-3.5 py-1.5 rounded-full text-[11px] font-bold border transition ${
                    startDate === nextMondayIso
                      ? 'bg-navy text-navy-text border-navy'
                      : 'bg-surface text-ink border-line'
                  }`}
                >
                  Senin Depan
                </button>
              </div>
            </div>
          </section>

          {/* Pace Belajar Otomatis */}
          <section className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted px-1">
              Pace Belajar Otomatis
            </h2>
            <div className="ocean-card p-4 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-xl font-extrabold text-ink tabular-nums">
                  {activePace}{' '}
                  <span className="text-xs font-semibold text-muted">kata / hari</span>
                </div>
                <span className="text-[11px] text-muted tabular-nums">
                  Sisa {remaining.toLocaleString('id-ID')} ÷ {Math.max(1, daysLeft)} hr
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={100}
                value={Math.min(100, Math.max(1, activePace))}
                onChange={(e) => setCustomPace(Number(e.target.value))}
                className="w-full accent-[var(--primary)]"
                aria-label="Target kata per hari"
              />
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  {presetValues.map((val) => {
                    const isActive = activePace === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setCustomPace(val === autoPace ? null : val)}
                        className={`px-3 py-1 rounded-full text-[11px] font-bold tabular-nums border transition ${
                          isActive
                            ? 'bg-navy text-navy-text border-navy'
                            : 'bg-surface text-ink border-line'
                        }`}
                      >
                        {val}
                      </button>
                    );
                  })}
                </div>
                <span className="text-[11px] text-muted">Selesai: {estFinish}</span>
              </div>
            </div>
          </section>

          {/* Full-Pill Primary Save Button */}
          <button
            type="button"
            onClick={() =>
              onSave({
                level,
                sessionType,
                targetDate,
                customPace,
                startDate,
              })
            }
            className="w-full py-3.5 rounded-full bg-navy text-navy-text text-xs font-bold active:scale-[0.99] transition shadow-sm"
          >
            {hasUnsavedChanges ? 'Simpan Perubahan Target' : 'Simpan Target JLPT'}
          </button>

          {/* Jadwal Hafalan Harian & Notifikasi */}
          <section className="ocean-card overflow-hidden">
            <div className="px-4 py-3.5 border-b border-line flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-xs font-extrabold text-ink leading-tight">
                  Jadwal Hafalan Harian &amp; Notifikasi
                </h2>
                <p className="text-[11px] text-muted tabular-nums mt-0.5">
                  {totalSessionWords} kata/hari ·{' '}
                  {activeModeCount <= 1
                    ? 'Langsung 1x'
                    : `Dicicil ${activeModeCount} sesi`}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.reminderEnabled}
                aria-label="Aktifkan notifikasi jadwal harian"
                onClick={() =>
                  onUpdateSettings({ reminderEnabled: !settings.reminderEnabled })
                }
                className={`relative w-10 h-6 rounded-full shrink-0 transition-colors ${
                  settings.reminderEnabled ? 'bg-primary' : 'bg-slate-400'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                    settings.reminderEnabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="px-4 py-3 border-b border-line grid grid-cols-3 gap-1.5">
              {(
                [
                  { label: 'Langsung 1x', sub: '50 kata', count: 1, preset: PRESET_SESSIONS_1X },
                  { label: 'Dicicil 2x', sub: '25 + 25', count: 2, preset: PRESET_SESSIONS_2X },
                  { label: 'Dicicil 3x', sub: '20 + 10 + 20', count: 3, preset: PRESET_SESSIONS_3X },
                ] as const
              ).map((p) => {
                const isSelected = activeModeCount === p.count;
                return (
                  <button
                    key={p.count}
                    type="button"
                    onClick={() => applySessionPreset(p.preset)}
                    className={`py-2 px-1 rounded-[14px] border text-center transition ${
                      isSelected
                        ? 'bg-primary-soft border-primary text-accent'
                        : 'bg-surface border-line text-ink'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight whitespace-nowrap">
                      {p.label}
                    </div>
                    <div className="text-[9.5px] text-muted tabular-nums mt-0.5">
                      {p.sub}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="divide-y divide-line">
              {reminderSessions.map((slot) => (
                <div
                  key={slot.id}
                  className={`px-4 py-3 space-y-2 ${slot.enabled ? '' : 'opacity-60'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-label={`Aktifkan sesi ${slot.label}`}
                      onClick={() => updateSessionSlot(slot.id, { enabled: !slot.enabled })}
                      className="flex items-center gap-2 min-w-0"
                    >
                      <span
                        className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 transition ${
                          slot.enabled
                            ? 'bg-navy text-navy-text'
                            : isDark
                              ? 'border border-slate-500'
                              : 'border border-slate-300'
                        }`}
                      >
                        {slot.enabled && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                      <span className="text-xs font-bold text-ink truncate">
                        {slot.label}
                      </span>
                    </button>

                    {reminderSessions.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Hapus sesi ${slot.label}`}
                        onClick={() => removeSessionSlot(slot.id)}
                        className="p-1 text-muted hover:text-ink"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="time"
                      aria-label={`Jam sesi ${slot.label}`}
                      value={slot.time}
                      onChange={(e) => {
                        if (e.target.value) updateSessionSlot(slot.id, { time: e.target.value });
                      }}
                      className="px-3 py-1.5 rounded-full bg-subtle border border-line text-xs font-semibold text-ink tabular-nums"
                    />

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Kurangi kata sesi ${slot.label}`}
                        onClick={() =>
                          updateSessionSlot(slot.id, {
                            words: Math.max(5, slot.words - 5),
                          })
                        }
                        className="w-7 h-7 rounded-full bg-surface border border-line flex items-center justify-center text-ink active:bg-subtle"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs font-bold text-ink tabular-nums min-w-[46px] text-center">
                        {slot.words} kata
                      </span>
                      <button
                        type="button"
                        aria-label={`Tambah kata sesi ${slot.label}`}
                        onClick={() =>
                          updateSessionSlot(slot.id, {
                            words: Math.min(100, slot.words + 5),
                          })
                        }
                        className="w-7 h-7 rounded-full bg-surface border border-line flex items-center justify-center text-ink active:bg-subtle"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="px-4 py-3 border-t border-line flex items-center justify-between gap-2">
              {reminderSessions.length < 4 ? (
                <button
                  type="button"
                  onClick={addSessionSlot}
                  className="text-xs font-bold text-primary inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Sesi</span>
                </button>
              ) : (
                <span className="text-[11px] text-muted">Maks. 4 sesi/hari</span>
              )}
              <span className="text-[10.5px] font-semibold text-muted tabular-nums">
                {activeModeCount} aktif · {settings.reminderEnabled ? 'ON' : 'OFF'}
              </span>
            </div>

            {reminderMessage && (
              <div className="px-4 py-2.5 border-t border-line bg-subtle text-[11px] text-muted leading-snug">
                {reminderMessage}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
