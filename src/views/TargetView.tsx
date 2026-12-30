import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Info,
  Languages,
  Layers,
  Minus,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Target,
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
  formatWeekdayShortId,
  getNextMondayIso,
  getTodayIso,
  getUpcomingJlptSessions,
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
  onUpdateSettings,
  onToggleScheduleTask,
  onToggleKotobaSession,
  onExecuteScheduleAction,
}: TargetViewProps) {
  const isDark = settings.theme === 'dark';
  const sessions = useMemo(() => getUpcomingJlptSessions(), []);
  const todayIso = useMemo(() => getTodayIso(), []);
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

  const [chartMetric, setChartMetric] = useState<'kotoba' | 'menit'>('kotoba');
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

  // Quiz dates set for streak computation
  const quizDateSet = useMemo(() => {
    const s = new Set<string>();
    for (const h of quizHistory) {
      if (!h.date) continue;
      const d = new Date(h.date);
      if (!Number.isNaN(d.getTime())) s.add(formatLocalIso(d));
    }
    return s;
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

  const todaySeconds = studySecondsByDate[todayIso] || 0;
  const todayMinLabel =
    todaySeconds === 0
      ? '0 mnt'
      : todaySeconds < 60
        ? '<1 mnt'
        : `${Math.round(todaySeconds / 60)} mnt`;
  const week7Words = last7Days.reduce((acc, r) => acc + r.words, 0);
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

  function getSessionIcon(id: string, cls = 'w-3.5 h-3.5') {
    if (id === 'pagi') return <Sunrise className={cls} />;
    if (id === 'siang') return <Sun className={cls} />;
    if (id === 'sore') return <Sunset className={cls} />;
    if (id === 'malam') return <Moon className={cls} />;
    return <Target className={cls} />;
  }

  function getSessionIconColor(id: string): string {
    if (id === 'malam') return 'text-indigo-400';
    if (id === 'sore') return 'text-orange-500';
    if (id === 'utama') return 'text-accent';
    return 'text-amber-500';
  }

  function getTypeBadgeStyle(type: ScheduleDayType): string {
    if (type === 'review') {
      return isDark
        ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
        : 'bg-amber-100 text-amber-800 border border-amber-200';
    }
    if (type === 'free') {
      return isDark
        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
        : 'bg-emerald-100 text-emerald-800 border border-emerald-200';
    }
    return isDark
      ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
      : 'bg-primary-soft text-accent border border-line';
  }

  function getDotClass(type: ScheduleDayType, active: boolean): string {
    if (type === 'review') return active ? 'bg-amber-300' : 'bg-amber-500';
    if (type === 'free') return active ? 'bg-emerald-300' : 'bg-emerald-500';
    return active ? 'bg-white' : 'bg-primary';
  }

  function getTaskIcon(taskId: string) {
    if (taskId.startsWith('fc') || taskId.startsWith('fk') || taskId === 'opt_fc') {
      return <Layers className="w-3.5 h-3.5 text-accent shrink-0" />;
    }
    if (taskId.startsWith('bp')) {
      return <Languages className="w-3.5 h-3.5 text-accent shrink-0" />;
    }
    if (
      taskId.startsWith('sim') ||
      taskId === 'opt_sim' ||
      taskId === 'hist_end' ||
      taskId === 'riwayat'
    ) {
      return (
        <Trophy
          className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-amber-300' : 'text-amber-600'}`}
        />
      );
    }
    return <BookOpen className="w-3.5 h-3.5 text-accent shrink-0" />;
  }

  const maxChartVal = Math.max(
    1,
    ...last7Days.map((d) => (chartMetric === 'kotoba' ? d.words : d.minutes))
  );

  const activeModeCount = enabledSessions.length;

  return (
    <div className="px-[14px] pt-2 pb-6 space-y-3.5">
      {/* 1. Active Target Summary Hero Card (3 Pilar) */}
      <section className="ocean-card p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-accent">
              <Target className="w-3.5 h-3.5 shrink-0" />
              <span>TARGET AKTIF · JLPT {currentConfig.level.toUpperCase()}</span>
            </div>
            <div className="text-sm font-bold text-ink mt-1">
              {formatFullDateId(currentConfig.targetDate)}
            </div>
            <div className="inline-flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded-full bg-subtle text-[10.5px] font-semibold text-ink">
              <Sparkles className="w-3 h-3 text-accent shrink-0" />
              <span>2 Hari Kotoba · 1 Bab Bunpou / minggu</span>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-primary text-white text-xs font-extrabold tabular-nums shrink-0">
            H-{savedDaysLeft}
          </span>
        </div>

        {/* 3-Pilar Progress Cards */}
        <div className="grid grid-cols-3 gap-2">
          <div className="p-2.5 rounded-xl bg-primary-soft text-center">
            <div className="text-[10.5px] font-semibold text-muted">Kotoba</div>
            <div className="text-[13.5px] font-extrabold text-ink tabular-nums mt-0.5">
              {completedKotobaDays}/{plan.totalKotobaDays}
              <span className="text-[10px] font-bold ml-0.5">Hari</span>
            </div>
            <div className="text-[10px] font-medium text-accent tabular-nums leading-tight mt-0.5">
              {savedStats.learned.toLocaleString('id-ID')}/
              {savedStats.total.toLocaleString('id-ID')} kata
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-subtle text-center">
            <div className="text-[10.5px] font-semibold text-muted">Bunpou</div>
            <div className="text-[13.5px] font-extrabold text-ink tabular-nums mt-0.5">
              {completedBunpouChapters}/{plan.totalBunpouChapters}
              <span className="text-[10px] font-bold ml-0.5">Bab</span>
            </div>
            <div className="text-[10px] font-medium text-muted tabular-nums leading-tight mt-0.5">
              {plan.totalBunpouGrammars} pola
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-subtle text-center">
            <div className="text-[10.5px] font-semibold text-muted">Simulasi</div>
            <div className="text-[13.5px] font-extrabold text-ink tabular-nums mt-0.5">
              {levelSimCount}/{plan.totalSimPackages}
              <span className="text-[10px] font-bold ml-0.5">Pkt</span>
            </div>
            <div className="text-[10px] font-medium text-muted leading-tight mt-0.5">
              selesai
            </div>
          </div>
        </div>

        {/* Progress Bar + Summary Line */}
        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-center justify-between text-[11px] tabular-nums">
            <span className="font-semibold text-ink">
              Progres Kotoba {currentConfig.level.toUpperCase()}
            </span>
            <span className="text-muted">
              {savedLearnedPct}% kata · {kotobaDayPct}% hari
            </span>
          </div>
          <div className="h-2 rounded-full bg-subtle overflow-hidden">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{
                width: `${Math.max(
                  savedStats.learned > 0 || completedKotobaDays > 0 ? 3 : 0,
                  Math.max(savedLearnedPct, kotobaDayPct)
                )}%`,
              }}
            />
          </div>
          <p className="text-[11px] text-muted leading-snug">
            Materi selesai{' '}
            <span className="font-bold text-ink">Minggu ke-{plan.totalMaterialWeeks}</span>
            {bufferWeeks > 0 ? (
              <>
                {' '}
                · sisa <span className="font-bold text-ink">~{bufferWeeks} minggu</span>{' '}
                Fukushu &amp; Simulasi
              </>
            ) : (
              ' · sesuaikan target tanggal untuk waktu review'
            )}
          </p>
        </div>
      </section>

      {/* 2. 3-Tab Segmented Pill */}
      <div className="p-1 rounded-full bg-surface border border-line grid grid-cols-3 gap-0.5">
        {(
          [
            ['jadwal', 'Jadwal'],
            ['stat', 'Timer & Stat'],
            ['atur', 'Atur Target'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`py-2 px-1 rounded-full text-[11.5px] font-bold whitespace-nowrap transition ${
              subTab === id
                ? 'bg-primary text-white shadow-sm'
                : 'text-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 3A. JADWAL */}
      {subTab === 'jadwal' && (
        <div className="space-y-3.5">
          {/* Week Selector Card */}
          <section className="ocean-card p-3 flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={weekNum <= 1}
              onClick={() => {
                setWeekNum((w) => Math.max(1, w - 1));
                setSelectedDayIdx(0);
              }}
              aria-label="Minggu sebelumnya"
              className={`w-9 h-9 rounded-xl border border-line flex items-center justify-center shrink-0 transition ${
                weekNum <= 1
                  ? 'bg-subtle text-slate-400 opacity-60'
                  : 'bg-surface text-ink active:scale-95'
              }`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="min-w-0 text-center">
              <div className="inline-flex items-center gap-1.5">
                <span className="text-sm font-extrabold text-ink">
                  Minggu {plan.weekNum}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-subtle text-[10px] font-bold text-accent tabular-nums">
                  {plan.weekNum}/{plan.totalExamWeeks}
                </span>
              </div>
              <div className="text-[10.5px] font-semibold text-accent mt-0.5">
                {plan.weekDateRange}
              </div>
              <div className="text-[11px] text-muted truncate mt-0.5">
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
              className={`w-9 h-9 rounded-xl border border-line flex items-center justify-center shrink-0 transition ${
                weekNum >= plan.totalExamWeeks
                  ? 'bg-subtle text-slate-400 opacity-60'
                  : 'bg-surface text-ink active:scale-95'
              }`}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </section>

          {/* 7-Day Selector Strip (H1–H7 + Real Weekday) */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-7 gap-1">
              {plan.days.map((d) => {
                const active = d.dayIdx === selectedDay.dayIdx;
                const reqTasks = d.tasks.filter((t) => !t.optional);
                const allDone =
                  reqTasks.length > 0 &&
                  reqTasks.every((t) => Boolean(scheduleDone[t.key]));
                const anyOptDone =
                  d.type === 'free' && d.tasks.some((t) => Boolean(scheduleDone[t.key]));
                const doneVisual = allDone || anyOptDone;

                return (
                  <button
                    key={d.dayIdx}
                    type="button"
                    aria-label={`${d.shortName} ${d.weekdayShort}`}
                    onClick={() => setSelectedDayIdx(d.dayIdx)}
                    className={`py-2 px-0.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition min-w-0 ${
                      active
                        ? 'bg-navy text-navy-text border-navy shadow-sm'
                        : d.isToday
                          ? 'bg-surface text-ink border-primary ring-1 ring-primary'
                          : 'bg-surface text-ink border-line'
                    }`}
                  >
                    <span className="text-[11px] font-extrabold leading-none whitespace-nowrap">
                      {d.shortName}
                    </span>
                    <span
                      className={`text-[9.5px] font-medium leading-none whitespace-nowrap ${
                        active ? 'opacity-85' : d.isToday ? 'text-accent font-bold' : 'text-muted'
                      }`}
                    >
                      {d.weekdayShort}
                    </span>
                    {doneVisual ? (
                      <span
                        className={`w-3.5 h-3.5 rounded-full flex items-center justify-center ${
                          active
                            ? 'bg-emerald-400 text-slate-900'
                            : 'bg-emerald-500 text-white'
                        }`}
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    ) : (
                      <span
                        className={`w-2 h-2 rounded-full ${getDotClass(d.type, active)}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-center gap-3.5 text-[10px] font-medium text-muted pt-0.5">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-primary" />
                Materi
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                Fukushu+Simulasi
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Bebas
              </span>
            </div>
          </div>

          {/* Selected Day Mission Card */}
          <section className="ocean-card p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <h2 className="text-base font-extrabold text-ink leading-tight">
                  {selectedDay.fullName}
                </h2>
                <span className="text-xs font-semibold text-muted whitespace-nowrap">
                  {selectedDay.dateLabel}
                </span>
                {selectedDay.isToday && (
                  <span className="px-2 py-0.5 rounded-full bg-primary text-white text-[10px] font-bold whitespace-nowrap">
                    Hari Ini
                  </span>
                )}
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 ${getTypeBadgeStyle(
                    selectedDay.type
                  )}`}
                >
                  {selectedDay.tag}
                </span>
              </div>
              <span className="text-xs font-bold text-muted tabular-nums shrink-0 pt-0.5">
                {selectedDay.type === 'free'
                  ? 'Opsional'
                  : `${selectedDayDoneCount}/${selectedDay.tasks.length}`}
              </span>
            </div>

            {selectedDay.type === 'free' && (
              <div
                className={`p-3 rounded-xl text-xs leading-relaxed border ${
                  isDark
                    ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                Hari bebas! Boleh <strong>istirahat / libur total</strong> supaya hafalan
                lebih segar, atau pilih latihan ringan di bawah kalau lagi semangat.
              </div>
            )}

            <div className="space-y-2.5">
              {selectedDay.tasks.map((task) => {
                const checked = Boolean(scheduleDone[task.key]);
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

                return (
                  <div
                    key={task.key}
                    className={`p-3 rounded-2xl border space-y-2.5 transition ${
                      checked
                        ? isDark
                          ? 'bg-emerald-500/10 border-emerald-500/30'
                          : 'bg-emerald-50 border-emerald-200'
                        : 'bg-canvas border-line'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => onToggleScheduleTask(task.key, allSlotIds)}
                        aria-label={`Tandai ${task.title}`}
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition ${
                          checked
                            ? 'bg-emerald-500 text-white'
                            : isDark
                              ? 'bg-surface border-2 border-slate-500'
                              : 'bg-surface border-2 border-slate-300'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {getTaskIcon(task.id)}
                          <span
                            className={`text-xs font-bold leading-snug ${
                              checked ? 'line-through text-muted' : 'text-ink'
                            }`}
                          >
                            {task.title}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted leading-snug mt-0.5 break-words">
                          {singleSessionInfo
                            ? `${singleSessionInfo.count} kata langsung · jam ${singleSessionInfo.time}`
                            : task.subtitle}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => onExecuteScheduleAction(task.action)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold shrink-0 border transition active:scale-95 ${
                          checked
                            ? 'bg-surface text-muted border-line'
                            : 'bg-primary text-white border-primary'
                        }`}
                      >
                        {task.actionLabel}
                      </button>
                    </div>

                    {/* Dynamic Session Split Grid (only shown when Dicicil 2x / 3x / 4x) */}
                    {showSplitGrid && sessionSplits && allSlotIds && (
                      <div
                        className={`grid gap-1.5 pt-0.5 ${
                          sessionSplits.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
                        }`}
                      >
                        {sessionSplits.map((slot) => {
                          const slotKey = `${task.key}_${slot.id}`;
                          const slotDone = Boolean(scheduleDone[slotKey]);
                          return (
                            <button
                              key={slot.id}
                              type="button"
                              aria-label={`Sesi ${slot.label} ${slot.start}–${slot.end}`}
                              onClick={() =>
                                onToggleKotobaSession(task.key, slot.id, allSlotIds)
                              }
                              className={`px-2 py-1.5 rounded-xl border text-left transition active:scale-[0.98] ${
                                slotDone
                                  ? isDark
                                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                                    : 'bg-emerald-500 border-emerald-500 text-white'
                                  : 'bg-surface border-line text-ink'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="inline-flex items-center gap-1 text-[10.5px] font-extrabold leading-none">
                                  {slotDone ? (
                                    <Check className="w-3 h-3 stroke-[3] shrink-0" />
                                  ) : (
                                    getSessionIcon(
                                      slot.id,
                                      `w-3 h-3 shrink-0 ${getSessionIconColor(slot.id)}`
                                    )
                                  )}
                                  <span>{slot.label}</span>
                                </span>
                                <span
                                  className={`text-[9.5px] font-semibold tabular-nums leading-none ${
                                    slotDone ? 'opacity-90' : 'text-muted'
                                  }`}
                                >
                                  {slot.count}
                                </span>
                              </div>
                              <div
                                className={`text-[9.5px] tabular-nums mt-1 leading-tight whitespace-nowrap ${
                                  slotDone ? 'opacity-90' : 'text-muted'
                                }`}
                              >
                                {slot.start}–{slot.end} · {slot.time}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Compact 7-Day Week Overview */}
          <section className="ocean-card p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h3 className="text-xs font-extrabold text-ink uppercase tracking-wide">
                Ringkasan Minggu {plan.weekNum}
              </h3>
              <span className="text-[10.5px] text-muted">Ketuk hari untuk lihat</span>
            </div>

            <div className="space-y-1.5">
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
                    className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                      active
                        ? 'bg-primary-soft border-primary'
                        : 'bg-canvas border-line'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${getDotClass(
                          d.type,
                          false
                        )}`}
                      />
                      <span className="text-xs font-extrabold text-ink w-5 shrink-0">
                        {d.shortName}
                      </span>
                      <span className="text-[10.5px] font-semibold text-muted w-7 shrink-0">
                        {d.weekdayShort}
                      </span>
                      <span className="text-[11px] text-muted truncate">
                        {d.summary}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {d.isToday && (
                        <span className="px-1.5 py-0.5 rounded-full bg-primary text-white text-[9px] font-bold leading-none">
                          Hari Ini
                        </span>
                      )}
                      {d.type === 'free' ? (
                        <span
                          className={`text-[10px] font-bold shrink-0 ${
                            isDark ? 'text-emerald-300' : 'text-emerald-700'
                          }`}
                        >
                          Bebas
                        </span>
                      ) : isComplete ? (
                        <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      ) : (
                        <span className="text-[10.5px] font-bold text-muted tabular-nums shrink-0">
                          {doneCount}/{reqTasks.length}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Roadmap Summary Card */}
          <section className="ocean-card p-3.5 space-y-2">
            <h3 className="text-xs font-extrabold text-ink uppercase tracking-wide px-0.5">
              Peta Selesai JLPT {currentConfig.level.toUpperCase()}
            </h3>
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-canvas border border-line">
                <span className="font-semibold text-ink">
                  Bunpou ({plan.totalBunpouChapters} Bab)
                </span>
                <span className="font-bold text-accent tabular-nums">
                  Minggu 1–{plan.totalBunpouWeeks}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-canvas border border-line">
                <span className="font-semibold text-ink">
                  Kotoba ({plan.totalKotobaDays} Hari)
                </span>
                <span className="font-bold text-accent tabular-nums">
                  Minggu 1–{plan.totalKotobaWeeks}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-canvas border border-line">
                <span className="font-semibold text-ink">
                  Fukushu &amp; Simulasi ({plan.totalSimPackages} Pkt)
                </span>
                <span
                  className={`font-bold tabular-nums ${
                    isDark ? 'text-emerald-300' : 'text-emerald-700'
                  }`}
                >
                  {bufferWeeks > 0
                    ? `Minggu ${plan.totalMaterialWeeks + 1}–${plan.totalExamWeeks} (~${bufferWeeks} mgg)`
                    : 'Di sela jadwal'}
                </span>
              </div>
            </div>
            <p className="text-[10.5px] text-muted leading-snug px-0.5 pt-0.5">
              Hari tanpa soal manual (mis. N2 Hari 21–35) otomatis pakai{' '}
              <strong className="text-ink">Latihan Otomatis 20 soal</strong>.
            </p>
          </section>
        </div>
      )}

      {/* 3B. TIMER & STAT */}
      {subTab === 'stat' && (
        <div className="space-y-3.5">
          {/* 1. Study Timer Card */}
          <section className="ocean-card p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Clock className="w-4 h-4 text-accent shrink-0" />
                <h2 className="text-sm font-extrabold text-ink whitespace-nowrap">
                  Timer Belajar
                </h2>
              </div>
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
                        ? 'bg-primary text-white shadow-sm'
                        : 'text-muted'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Dynamic Session Tag Chips */}
            <div className="flex flex-wrap gap-1">
              {timerTagOptions.map((opt) => {
                const active = activeTimerTag === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => timer.setTag(opt.id)}
                    className={`px-2 py-1 rounded-full text-[10px] font-bold border whitespace-nowrap transition ${
                      active
                        ? 'bg-navy text-navy-text border-navy'
                        : 'bg-canvas text-ink border-line'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Big Clock Display */}
            <div className="p-4 rounded-2xl bg-canvas border border-line text-center space-y-2">
              <div className="text-4xl font-extrabold tabular-nums tracking-tight text-ink">
                {formatClock(timerDisplaySec)}
              </div>
              <div>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                    timer.running
                      ? isDark
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-emerald-100 text-emerald-800'
                      : 'bg-subtle text-muted'
                  }`}
                >
                  {timer.running && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  )}
                  {timerStatusText}
                </span>
              </div>

              {timer.mode === 'countdown' && (
                <div className="h-2 rounded-full bg-subtle overflow-hidden mt-1">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-300"
                    style={{ width: `${timerPct}%` }}
                  />
                </div>
              )}
            </div>

            {/* Countdown Presets */}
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
                          : 'bg-surface text-ink border-line'
                      }`}
                    >
                      {min}m
                    </button>
                  );
                })}
              </div>
            )}

            {/* Action Buttons */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={timer.toggleStartPause}
                className="py-2.5 px-2 rounded-xl bg-primary text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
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
                className="py-2.5 px-2 rounded-xl bg-surface border border-line text-ink text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                disabled={timer.elapsedSec < 1}
                onClick={timer.saveNow}
                className="py-2.5 px-2 rounded-xl bg-navy text-navy-text text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition disabled:opacity-45"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan</span>
              </button>
            </div>
          </section>

          {/* 2. 4 Stat Metric Cards */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="ocean-card p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted">
                <Flame
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isDark ? 'text-amber-300' : 'text-amber-500'
                  }`}
                />
                <span>Streak Belajar</span>
              </div>
              <div className="text-xl font-extrabold text-ink tabular-nums">
                {streakDays} <span className="text-xs font-bold text-muted">hari</span>
              </div>
              <div className="text-[10.5px] text-muted">aktif beruntun</div>
            </div>

            <div className="ocean-card p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted">
                <Clock className="w-3.5 h-3.5 text-accent shrink-0" />
                <span>Waktu Belajar</span>
              </div>
              <div className="text-xl font-extrabold text-ink tabular-nums">
                {todayMinLabel}
              </div>
              <div className="text-[10.5px] text-muted tabular-nums">
                7 hari: {week7Min} mnt
              </div>
            </div>

            <div className="ocean-card p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted">
                <BookOpen className="w-3.5 h-3.5 text-accent shrink-0" />
                <span>Kotoba Hari Ini</span>
              </div>
              <div className="text-xl font-extrabold text-ink tabular-nums">
                {todayLearnedCount}
                <span className="text-xs font-bold text-muted">/{totalSessionWords}</span>
              </div>
              <div className="text-[10.5px] text-muted tabular-nums">
                total {savedStats.learned.toLocaleString('id-ID')} kata
              </div>
            </div>

            <div className="ocean-card p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted">
                <Trophy
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isDark ? 'text-emerald-300' : 'text-emerald-600'
                  }`}
                />
                <span>Rata-rata Simulasi</span>
              </div>
              <div className="text-xl font-extrabold text-ink tabular-nums">
                {avgSimScore !== null ? `${avgSimScore}%` : '—'}
              </div>
              <div className="text-[10.5px] text-muted tabular-nums">
                {levelSimAttempts.length} ujian {currentConfig.level.toUpperCase()}
              </div>
            </div>
          </div>

          {/* 3. 7-Day Activity Bar Chart */}
          <section className="ocean-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <BarChart3 className="w-4 h-4 text-accent shrink-0" />
                <h3 className="text-sm font-extrabold text-ink truncate">
                  Aktivitas 7 Hari Terakhir
                </h3>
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
                    className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold transition ${
                      chartMetric === m ? 'bg-primary text-white shadow-sm' : 'text-muted'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 pt-2">
              {last7Days.map((d) => {
                const val = chartMetric === 'kotoba' ? d.words : d.minutes;
                const heightPx =
                  val > 0 ? Math.max(12, Math.round((val / maxChartVal) * 86)) : 6;
                return (
                  <div key={d.iso} className="flex flex-col items-center gap-1">
                    <div className="h-[110px] w-full flex flex-col items-center justify-end gap-1">
                      <span
                        className={`text-[10px] font-bold tabular-nums leading-none ${
                          d.isToday ? 'text-accent' : 'text-muted'
                        }`}
                      >
                        {val}
                      </span>
                      <div
                        className={`w-full max-w-[28px] rounded-t-lg transition-all duration-300 ${
                          val === 0
                            ? 'bg-subtle'
                            : d.isToday
                              ? 'bg-primary'
                              : isDark
                                ? 'bg-sky-500/50'
                                : 'bg-sky-300'
                        }`}
                        style={{ height: `${heightPx}px` }}
                      />
                    </div>
                    <span
                      className={`text-[10px] leading-none whitespace-nowrap ${
                        d.isToday ? 'font-extrabold text-accent' : 'font-medium text-muted'
                      }`}
                    >
                      {d.weekday}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="pt-1 border-t border-line flex items-center justify-between text-[11px]">
              <span className="text-muted">Total 7 hari</span>
              <span className="font-extrabold text-ink tabular-nums">
                {chartMetric === 'kotoba' ? `${week7Words} kata` : `${week7Min} menit`}
              </span>
            </div>
          </section>

          {/* 4. Material Progress Breakdown */}
          <section className="ocean-card p-4 space-y-3">
            <h3 className="text-xs font-extrabold text-ink uppercase tracking-wide">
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
                  barClass: 'bg-emerald-500',
                },
                {
                  label: 'Bunpou',
                  val: completedBunpouChapters,
                  max: plan.totalBunpouChapters,
                  unit: 'Bab',
                  barClass: 'bg-indigo-500',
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
                  <div key={row.label} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                      <span className="font-bold text-ink">{row.label}</span>
                      <span className="text-muted">
                        {row.val.toLocaleString('id-ID')} /{' '}
                        {row.max.toLocaleString('id-ID')} {row.unit} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-subtle overflow-hidden">
                      <div
                        className={`h-full rounded-full ${row.barClass} transition-all duration-300`}
                        style={{ width: `${row.val > 0 ? Math.max(3, pct) : 0}%` }}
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
          {/* Today quick stat inside Atur Target */}
          <div className="ocean-card p-3.5 flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-ink">Hafalan Kotoba Hari Ini</div>
              <div className="text-[11px] text-muted">
                Otomatis bertambah saat centang hijau kata baru
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-primary-soft text-accent text-xs font-extrabold tabular-nums">
              {todayLearnedCount} kata
            </span>
          </div>

          {/* Level Target Selector */}
          <section className="space-y-2">
            <h2 className="text-sm font-bold text-ink">Pilih Level Target</h2>
            <div className="grid grid-cols-3 gap-2.5">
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
                    className={`p-3 rounded-2xl border text-left transition ${
                      active
                        ? 'bg-navy text-navy-text border-navy'
                        : 'bg-surface text-ink border-line'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-base font-extrabold">{lv.toUpperCase()}</span>
                      {active && (
                        <span className="w-5 h-5 rounded-full bg-white text-navy flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div
                      className={`text-[10.5px] font-semibold tabular-nums mt-1 ${
                        active ? 'opacity-90' : 'text-muted'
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
          <section className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-bold text-ink">Sesi Ujian JLPT</h2>
              <span className="text-[11px] text-muted">
                Otomatis Minggu ke-1 Juli &amp; Desember
              </span>
            </div>

            <div className="space-y-2.5">
              {sessions.map((s) => {
                const selected = sessionType === s.sessionType && targetDate === s.dateStr;
                return (
                  <button
                    key={s.dateStr}
                    type="button"
                    onClick={() => selectSession(s.sessionType, s.dateStr)}
                    className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition ${
                      selected ? 'bg-primary-soft border-primary' : 'bg-surface border-line'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-primary border-primary text-white'
                            : 'border-line bg-surface'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-ink">{s.label}</div>
                        <div className="text-xs text-muted">{s.formattedFull}</div>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 tabular-nums ${
                        selected ? 'bg-primary text-white' : 'bg-subtle text-ink'
                      }`}
                    >
                      H-{s.daysLeft}
                    </span>
                  </button>
                );
              })}

              {/* Custom Date */}
              <div
                className={`p-3.5 rounded-2xl border transition space-y-2 ${
                  sessionType === 'custom'
                    ? 'bg-primary-soft border-primary'
                    : 'bg-surface border-line'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSessionType('custom')}
                  className="w-full flex items-center justify-between gap-2 text-left"
                >
                  <div className="flex items-center gap-2.5">
                    <Calendar className="w-4 h-4 text-accent" />
                    <span className="text-sm font-bold text-ink">
                      Atur Tanggal Sendiri (Custom)
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted" />
                </button>
                {sessionType === 'custom' && (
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
                    className="w-full px-3 py-2 rounded-xl border border-line bg-surface text-ink text-sm"
                  />
                )}
              </div>
            </div>
          </section>

          {/* Tanggal Mulai Jadwal (Opsi A) */}
          <section className="space-y-2">
            <h2 className="text-sm font-bold text-ink">Tanggal Mulai Jadwal</h2>
            <div className="ocean-card p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-muted">
                    Hari 1 (H1) dimulai pada
                  </div>
                  <div className="text-sm font-extrabold text-ink mt-0.5">
                    {formatFullDateId(startDate)}
                  </div>
                </div>
                <Calendar className="w-4 h-4 text-accent shrink-0" />
              </div>

              <input
                type="date"
                aria-label="Tanggal mulai jadwal"
                value={startDate}
                onChange={(e) => {
                  if (e.target.value) setStartDate(e.target.value);
                }}
                className="w-full px-3 py-2 rounded-xl border border-line bg-canvas text-ink text-sm font-semibold"
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStartDate(todayIso)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                    startDate === todayIso
                      ? 'bg-primary text-white border-primary'
                      : 'bg-surface text-ink border-line'
                  }`}
                >
                  Mulai Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => setStartDate(nextMondayIso)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                    startDate === nextMondayIso
                      ? 'bg-primary text-white border-primary'
                      : 'bg-surface text-ink border-line'
                  }`}
                >
                  Senin Depan
                </button>
              </div>
              <p className="text-[11px] text-muted leading-snug">
                Urutan H1–H7 otomatis menyesuaikan tanggal mulai pilihanmu (H3 &amp; H6
                tetap Fukushu + Simulasi, H7 tetap Bebas).
              </p>
            </div>
          </section>

          {/* Pace Belajar Otomatis */}
          <section className="space-y-2">
            <h2 className="text-sm font-bold text-ink">Pace Belajar Otomatis</h2>
            <div className="ocean-card p-4 space-y-3.5">
              <div className="px-3 py-2 rounded-xl bg-primary-soft text-xs font-medium text-ink tabular-nums">
                Sisa {remaining.toLocaleString('id-ID')} kata ÷ {Math.max(1, daysLeft)} hari
              </div>
              <div className="text-2xl font-extrabold text-ink tabular-nums">
                {activePace} <span className="text-base font-bold">kata / hari</span>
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
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted">Presets:</span>
                {presetValues.map((val) => {
                  const isActive = activePace === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setCustomPace(val === autoPace ? null : val)}
                      className={`px-3 py-1 rounded-full font-bold tabular-nums border transition ${
                        isActive
                          ? 'bg-primary text-white border-primary'
                          : 'bg-surface text-ink border-line'
                      }`}
                    >
                      {val}
                    </button>
                  );
                })}
                <span className="text-muted">kata/hari</span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted pt-1">
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>Estimasi selesai (mode harian rata): {estFinish}</span>
              </div>
            </div>
          </section>

          {/* Save Button */}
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
            className="w-full py-3.5 rounded-2xl text-sm font-bold text-white flex items-center justify-center gap-2 active:scale-[0.99] transition"
            style={{
              background: 'linear-gradient(90deg, var(--navy) 0%, var(--primary) 100%)',
            }}
          >
            <span>
              {hasUnsavedChanges ? 'Simpan Perubahan Target' : 'Simpan Target JLPT'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>

          {/* Jadwal Hafalan Harian & Notifikasi (Fleksibel 1x / 2x / 3x / 4x) */}
          <section className="ocean-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-accent shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-ink leading-tight">
                    Jadwal Hafalan Harian &amp; Notifikasi
                  </h2>
                  <p className="text-[11px] text-muted leading-snug tabular-nums">
                    Total {totalSessionWords} kata/hari ·{' '}
                    {activeModeCount <= 1
                      ? 'Langsung 1x'
                      : `Dicicil ${activeModeCount} sesi`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.reminderEnabled}
                aria-label="Aktifkan notifikasi jadwal harian"
                onClick={() =>
                  onUpdateSettings({ reminderEnabled: !settings.reminderEnabled })
                }
                className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${
                  settings.reminderEnabled ? 'bg-primary' : 'bg-slate-400'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    settings.reminderEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* 3 Quick Mode Presets */}
            <div className="grid grid-cols-3 gap-1.5">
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
                    className={`py-2 px-1 rounded-xl border text-center transition active:scale-[0.98] ${
                      isSelected
                        ? 'bg-primary-soft border-primary text-ink'
                        : 'bg-surface border-line text-ink'
                    }`}
                  >
                    <div
                      className={`text-[11px] font-extrabold leading-tight whitespace-nowrap ${
                        isSelected ? 'text-accent' : 'text-ink'
                      }`}
                    >
                      {p.label}
                    </div>
                    <div className="text-[9.5px] font-semibold text-muted tabular-nums mt-0.5">
                      {p.sub}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Editable Session Rows (1..4) */}
            <div className="space-y-2">
              {reminderSessions.map((slot) => (
                <div
                  key={slot.id}
                  className={`p-2.5 rounded-xl border space-y-2 transition ${
                    slot.enabled ? 'bg-canvas border-line' : 'bg-subtle border-line opacity-70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-label={`Aktifkan sesi ${slot.label}`}
                      onClick={() => updateSessionSlot(slot.id, { enabled: !slot.enabled })}
                      className="flex items-center gap-2 min-w-0"
                    >
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition ${
                          slot.enabled
                            ? 'bg-primary text-white'
                            : isDark
                              ? 'bg-surface border border-slate-500'
                              : 'bg-surface border border-slate-300'
                        }`}
                      >
                        {slot.enabled && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </span>
                      {getSessionIcon(slot.id, `w-3.5 h-3.5 shrink-0 ${getSessionIconColor(slot.id)}`)}
                      <span className="text-xs font-extrabold text-ink truncate">
                        {slot.label}
                      </span>
                    </button>

                    {reminderSessions.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Hapus sesi ${slot.label}`}
                        onClick={() => removeSessionSlot(slot.id)}
                        className="w-7 h-7 rounded-lg bg-surface border border-line flex items-center justify-center text-muted active:scale-95"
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
                      className="px-2.5 py-1.5 rounded-lg bg-surface border border-line text-xs font-bold text-ink tabular-nums"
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
                        className="w-7 h-7 rounded-lg bg-surface border border-line flex items-center justify-center text-ink active:scale-95"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs font-extrabold text-ink tabular-nums min-w-[46px] text-center">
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
                        className="w-7 h-7 rounded-lg bg-surface border border-line flex items-center justify-center text-ink active:scale-95"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              {reminderSessions.length < 4 ? (
                <button
                  type="button"
                  onClick={addSessionSlot}
                  className="px-2.5 py-1.5 rounded-full bg-subtle border border-line text-[11px] font-bold text-ink inline-flex items-center gap-1 active:scale-95 transition"
                >
                  <Plus className="w-3 h-3" />
                  <span>Tambah Sesi</span>
                </button>
              ) : (
                <span className="text-[10.5px] font-semibold text-muted">
                  Maks. 4 sesi/hari
                </span>
              )}
              <span className="text-[10.5px] text-muted tabular-nums">
                {activeModeCount} sesi aktif · notifikasi{' '}
                {settings.reminderEnabled ? 'ON' : 'OFF'}
              </span>
            </div>

            {reminderMessage && (
              <p className="text-[11px] text-muted leading-snug">{reminderMessage}</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
