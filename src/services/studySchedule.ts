import type { BunpouDataset, JlptLevel, KotobaDataset, ReminderSessionSlot } from '../types';
import {
  addDaysIso,
  calcDaysLeft,
  formatDayMonthShortId,
  formatWeekdayDateShortId,
  formatWeekdayShortId,
  getTodayIso,
  parseLocalDate,
} from './jlptTarget';

export type ScheduleDayType = 'study' | 'review' | 'free';

export interface KotobaSessionFilter {
  day: number;
  start: number;
  end: number;
  label: string;
  time?: string;
  taskKey?: string;
  slotId?: string;
  allSlotIds?: string[];
}

export interface ScheduleBunpouItem {
  grammarId: number;
  chapterNum: number;
  orderNum: number; // 1-based position within chapter
  title: string; // stripFurigana(g.t)
  meaning: string; // g.a
}

export type ScheduleAction =
  | { kind: 'kotoba'; day: number; range?: Omit<KotobaSessionFilter, 'day'> }
  | { kind: 'flashcard-part'; day: number; part: 1 | 2 }
  | { kind: 'flashcard-day'; day: number }
  | { kind: 'flashcard-picker' }
  | {
      kind: 'bunpou-chapter';
      chapterNum: number;
      grammarId?: number;
      scopedGrammarIds?: number[];
      scopeLabel?: string;
      taskKey?: string;
    }
  | { kind: 'simulasi'; subTab?: 'ujian' | 'sulit' | 'riwayat'; day?: number };

export interface ScheduleTask {
  id: string;
  key: string;
  title: string;
  subtitle: string;
  actionLabel: string;
  action: ScheduleAction;
  optional?: boolean;
  wordRange?: { start: number; end: number };
  bunpouItems?: ScheduleBunpouItem[];
}

export interface ScheduleDayPlan {
  dayIdx: number; // 0=H1 .. 6=H7
  shortName: string; // H1..H7
  fullName: string; // Hari 1..Hari 7
  dateIso: string;
  weekdayShort: string; // Rab, Kam, ...
  dateShort: string; // 30 Des
  dateLabel: string; // Rab, 30 Des
  isToday: boolean;
  type: ScheduleDayType;
  tag: string;
  summary: string;
  tasks: ScheduleTask[];
}

export interface WeeklySchedulePlan {
  weekNum: number;
  totalMaterialWeeks: number;
  totalKotobaWeeks: number;
  totalBunpouWeeks: number;
  totalExamWeeks: number;
  totalKotobaDays: number;
  totalBunpouChapters: number;
  totalBunpouGrammars: number;
  totalSimPackages: number;
  isReviewPhase: boolean;
  weekHeadline: string;
  weekDateRange: string;
  days: ScheduleDayPlan[];
}

const FALLBACK_KOTOBA_DAYS: Record<JlptLevel, number> = {
  n2: 35,
  n3: 22,
  n4: 25,
};

const FALLBACK_BUNPOU_CHAPTERS: Record<JlptLevel, number> = {
  n2: 15,
  n3: 13,
  n4: 25,
};

const FALLBACK_BUNPOU_GRAMMARS: Record<JlptLevel, number> = {
  n2: 135,
  n3: 110,
  n4: 104,
};

const FALLBACK_SIM_PACKAGES: Record<JlptLevel, number> = {
  n2: 22,
  n3: 32,
  n4: 8,
};

const DAY_NAMES: Array<{ short: string; full: string }> = [
  { short: 'H1', full: 'Hari 1' },
  { short: 'H2', full: 'Hari 2' },
  { short: 'H3', full: 'Hari 3' },
  { short: 'H4', full: 'Hari 4' },
  { short: 'H5', full: 'Hari 5' },
  { short: 'H6', full: 'Hari 6' },
  { short: 'H7', full: 'Hari 7' },
];

export function stripFurigana(text: string): string {
  return text.replace(/\{[^}]*\}/g, '').trim();
}

export interface WordSessionSplit {
  id: ReminderSessionSlot['id'];
  label: string;
  time: string;
  start: number;
  end: number;
  count: number;
}

export function splitRangeIntoSessions(
  start: number,
  end: number,
  sessions: ReminderSessionSlot[]
): WordSessionSplit[] {
  const total = Math.max(0, end - start + 1);
  const enabled = Array.isArray(sessions) ? sessions.filter((s) => s.enabled) : [];
  const activeSlots: ReminderSessionSlot[] =
    enabled.length > 0
      ? enabled.slice(0, 4)
      : sessions.length > 0
        ? [sessions[0]]
        : [{ id: 'utama', label: 'Langsung', enabled: true, time: '20:00', words: total || 50 }];

  const weights = activeSlots.map((s) => Math.max(1, s.words));
  const weightSum = weights.reduce((acc, w) => acc + w, 0);

  let counts: number[];
  if (activeSlots.length === 1) {
    counts = [total];
  } else if (weightSum === total) {
    counts = weights;
  } else {
    counts = [];
    let used = 0;
    for (let i = 0; i < activeSlots.length; i++) {
      if (i === activeSlots.length - 1) {
        counts.push(Math.max(0, total - used));
      } else {
        const c = Math.max(1, Math.round((total * weights[i]) / weightSum));
        const clamped = Math.min(c, Math.max(0, total - used));
        counts.push(clamped);
        used += clamped;
      }
    }
  }

  let cursor = start;
  return activeSlots.map((slot, idx) => {
    const count = counts[idx];
    const slotStart = cursor;
    const slotEnd = count > 0 ? cursor + count - 1 : cursor - 1;
    cursor += count;
    return {
      id: slot.id,
      label: slot.label,
      time: slot.time,
      start: slotStart,
      end: slotEnd,
      count,
    };
  });
}

export function getCurrentSchedulePosition(
  startDate: string,
  totalExamWeeks: number,
  now = new Date()
): { weekNum: number; dayIdx: number } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start = parseLocalDate(startDate || getTodayIso(now));
  const diffDays = Math.floor((today.getTime() - start.getTime()) / 86400000);
  if (diffDays <= 0) {
    return { weekNum: 1, dayIdx: 0 };
  }
  const safeWeeks = Math.max(1, totalExamWeeks);
  const weekNum = Math.min(safeWeeks, Math.floor(diffDays / 7) + 1);
  const dayIdx = diffDays >= safeWeeks * 7 ? 6 : diffDays % 7;
  return { weekNum, dayIdx };
}

/**
 * Distribute chapter grammar IDs across 4 study days (H1, H2, H4, H5).
 * Spreads remainders to indices [0, 2, 1, 3] so:
 * - 12 -> [3, 3, 3, 3]
 * - 11 -> [3, 3, 3, 2]
 * - 10 -> [3, 2, 3, 2]
 * - 9  -> [3, 2, 2, 2]
 * - 8  -> [2, 2, 2, 2]
 * - 6  -> [2, 1, 2, 1]
 */
export function splitGrammarIdsFor4Days(ids: number[]): [number[], number[], number[], number[]] {
  const n = ids.length;
  const base = Math.floor(n / 4);
  const rem = n % 4;
  const sizes = [base, base, base, base];
  const order = [0, 2, 1, 3];
  for (let i = 0; i < rem; i++) {
    sizes[order[i]] += 1;
  }
  const result: [number[], number[], number[], number[]] = [[], [], [], []];
  let cursor = 0;
  for (let slot = 0; slot < 4; slot++) {
    result[slot] = ids.slice(cursor, cursor + sizes[slot]);
    cursor += sizes[slot];
  }
  return result;
}

function getPartRange(
  kotobaData: KotobaDataset | null,
  day: number,
  part: 1 | 2
): { start: number; end: number; count: number } {
  const words = kotobaData?.days[String(day)] || [];
  const total = words.length > 0 ? words.length : 100;
  const cut = Math.ceil(total / 2);
  if (part === 1) {
    return { start: 1, end: cut, count: cut };
  }
  return { start: cut + 1, end: total, count: Math.max(0, total - cut) };
}

function formatGrammarSlot(
  bunpouData: BunpouDataset | null,
  slotIds: number[],
  startPos1Based: number,
  chLabel: string,
  suffix = ''
): { title: string; subtitle: string; summaryShort: string } {
  const endPos = startPos1Based + slotIds.length - 1;
  const range = startPos1Based === endPos ? `#${startPos1Based}` : `#${startPos1Based}–#${endPos}`;
  const patterns = slotIds
    .map((id) => {
      const g = bunpouData?.grammars[String(id)];
      return g ? stripFurigana(g.t) : `#${id}`;
    })
    .filter(Boolean);
  return {
    title: `Bunpou ${chLabel} (${range})`,
    subtitle: `${patterns.join(' · ')}${suffix}`,
    summaryShort: `${chLabel} ${range}`,
  };
}

function buildBunpouItems(
  bunpouData: BunpouDataset | null,
  chapterNum: number,
  ids: number[],
  startOrder1Based: number
): ScheduleBunpouItem[] {
  return ids.map((gid, idx) => {
    const g = bunpouData?.grammars[String(gid)];
    return {
      grammarId: gid,
      chapterNum,
      orderNum: startOrder1Based + idx,
      title: g ? stripFurigana(g.t) : `Pola #${startOrder1Based + idx}`,
      meaning: g?.a || '',
    };
  });
}

export function buildWeeklySchedule(params: {
  level: JlptLevel;
  weekNum: number;
  targetDate: string;
  startDate?: string;
  kotobaData: KotobaDataset | null;
  bunpouData: BunpouDataset | null;
  difficultCount: number;
}): WeeklySchedulePlan {
  const { level, targetDate, kotobaData, bunpouData, difficultCount } = params;
  const levelUpper = level.toUpperCase();
  const todayIso = getTodayIso();
  const effectiveStartDate = params.startDate || todayIso;

  const kotobaDayKeys = kotobaData
    ? Object.keys(kotobaData.days)
        .map(Number)
        .filter((n) => Number.isFinite(n) && n > 0)
        .sort((a, b) => a - b)
    : [];
  const totalKotobaDays =
    kotobaDayKeys.length > 0 ? kotobaDayKeys.length : FALLBACK_KOTOBA_DAYS[level];

  const chapters = bunpouData?.chapters || [];
  const totalBunpouChapters =
    chapters.length > 0 ? chapters.length : FALLBACK_BUNPOU_CHAPTERS[level];
  const totalBunpouGrammars = bunpouData
    ? Object.keys(bunpouData.grammars).length
    : FALLBACK_BUNPOU_GRAMMARS[level];

  const kotobaQuizCount = kotobaData
    ? Object.keys(kotobaData.quizzes || {}).length +
      Object.keys(kotobaData.mixQuizzes || {}).length
    : 0;
  const bunpouSimCount = chapters.filter((c) => (c.simQuiz || []).length > 0).length;
  const totalSimPackages =
    kotobaData || bunpouData
      ? kotobaQuizCount + bunpouSimCount
      : FALLBACK_SIM_PACKAGES[level];

  const totalKotobaWeeks = Math.max(1, Math.ceil(totalKotobaDays / 2));
  const totalBunpouWeeks = Math.max(1, totalBunpouChapters);
  const totalMaterialWeeks = Math.max(totalKotobaWeeks, totalBunpouWeeks);

  const daysLeft = calcDaysLeft(targetDate);
  const totalExamWeeks = Math.max(totalMaterialWeeks, Math.ceil(daysLeft / 7));
  const weekNum = Math.min(totalExamWeeks, Math.max(1, params.weekNum));
  const isReviewPhase = weekNum > totalMaterialWeeks;

  const dayLabel = kotobaData?.dayLabel || 'Hari';
  const dayOffset = kotobaData?.dayOffset || 0;
  const keyPrefix = `${level}_w${weekNum}`;

  const makeKey = (dayIdx: number, id: string) => `${keyPrefix}_d${dayIdx}_${id}`;

  const makeDateMeta = (dayIdx: number) => {
    const dateIso = addDaysIso(effectiveStartDate, (weekNum - 1) * 7 + dayIdx);
    return {
      dateIso,
      weekdayShort: formatWeekdayShortId(dateIso),
      dateShort: formatDayMonthShortId(dateIso),
      dateLabel: formatWeekdayDateShortId(dateIso),
      isToday: dateIso === todayIso,
    };
  };

  const weekStartMeta = makeDateMeta(0);
  const weekEndMeta = makeDateMeta(6);
  const weekDateRange = `${weekStartMeta.dateShort} – ${weekEndMeta.dateShort}`;

  const sundayOptionalTasks: ScheduleTask[] = [
    {
      id: 'opt_sulit',
      key: makeKey(6, 'opt_sulit'),
      title: 'Fukushu Kata Sulit',
      subtitle:
        difficultCount > 0
          ? `${difficultCount} kata tersimpan untuk diulang`
          : 'Cek & latih kosakata yang sering salah',
      actionLabel: 'Buka',
      action: { kind: 'simulasi', subTab: 'sulit' },
      optional: true,
    },
    {
      id: 'opt_fc',
      key: makeKey(6, 'opt_fc'),
      title: 'Flashcard Jatuh Tempo',
      subtitle: 'Ulang kartu SRS yang waktunya review',
      actionLabel: 'Flashcard',
      action: { kind: 'flashcard-picker' },
      optional: true,
    },
    {
      id: 'opt_sim',
      key: makeKey(6, 'opt_sim'),
      title: 'Simulasi Tambahan',
      subtitle: 'Ulang simulasi yang nilainya masih kurang',
      actionLabel: 'Simulasi',
      action: { kind: 'simulasi', subTab: 'ujian' },
      optional: true,
    },
  ];

  // Helper to build Simulasi task with Latihan Otomatis fallback when manual quiz is absent
  const buildSimTask = (
    dayIdx: number,
    id: string,
    dayNum: number | null,
    dispNum: number | null,
    quizLen: number,
    emptyMixSubtitle: string
  ): ScheduleTask => {
    if (dayNum !== null && dispNum !== null && quizLen > 0) {
      return {
        id,
        key: makeKey(dayIdx, id),
        title: `Simulasi Kotoba ${levelUpper} · ${dayLabel} ${dispNum}`,
        subtitle: `${quizLen} soal resmi format JLPT`,
        actionLabel: 'Simulasi',
        action: { kind: 'simulasi', subTab: 'ujian', day: dayNum },
      };
    }
    if (dayNum !== null && dispNum !== null) {
      return {
        id,
        key: makeKey(dayIdx, id),
        title: `Latihan Otomatis ${levelUpper} · ${dayLabel} ${dispNum}`,
        subtitle: `20 soal otomatis dari kosakata ${dayLabel} ${dispNum}`,
        actionLabel: 'Latihan',
        action: { kind: 'simulasi', subTab: 'ujian', day: dayNum },
      };
    }
    return {
      id,
      key: makeKey(dayIdx, id),
      title: `Simulasi Gabungan ${levelUpper} (Mix)`,
      subtitle: emptyMixSubtitle,
      actionLabel: 'Simulasi',
      action: { kind: 'simulasi', subTab: 'ujian' },
    };
  };

  // Review phase (after all Kotoba days & Bunpou chapters are finished)
  if (isReviewPhase) {
    const revIdx = weekNum - totalMaterialWeeks;
    const chA = chapters.length > 0 ? chapters[(revIdx * 2 - 2) % chapters.length] : null;
    const chB = chapters.length > 0 ? chapters[(revIdx * 2 - 1) % chapters.length] : null;
    const days: ScheduleDayPlan[] = [
      {
        dayIdx: 0,
        shortName: DAY_NAMES[0].short,
        fullName: DAY_NAMES[0].full,
        ...makeDateMeta(0),
        type: 'review',
        tag: 'Fukushu',
        summary: `Flashcard SRS · ${chA ? `Ulang ${chA.label}` : 'Ulang Bunpou'}`,
        tasks: [
          {
            id: 'fc_due',
            key: makeKey(0, 'fc_due'),
            title: 'Fukushu Flashcard Jatuh Tempo',
            subtitle: `Putaran review minggu ke-${revIdx} · kejar kartu jatuh tempo`,
            actionLabel: 'Flashcard',
            action: { kind: 'flashcard-picker' },
          },
          {
            id: 'bp_rev',
            key: makeKey(0, 'bp_rev'),
            title: chA ? `Ulang Bunpou ${chA.label}` : 'Ulang Bunpou Putaran 2',
            subtitle: chA ? `${stripFurigana(chA.title)} (${chA.grammarIds.length} pola)` : 'Review pola penting',
            actionLabel: 'Buka',
            action: chA
              ? {
                  kind: 'bunpou-chapter',
                  chapterNum: chA.num,
                  grammarId: chA.grammarIds[0],
                  scopedGrammarIds: chA.grammarIds,
                  scopeLabel: `Ulang ${chA.label}`,
                  taskKey: makeKey(0, 'bp_rev'),
                }
              : { kind: 'simulasi', subTab: 'ujian' },
            bunpouItems: chA
              ? buildBunpouItems(bunpouData, chA.num, chA.grammarIds, 1)
              : undefined,
          },
        ],
      },
      {
        dayIdx: 1,
        shortName: DAY_NAMES[1].short,
        fullName: DAY_NAMES[1].full,
        ...makeDateMeta(1),
        type: 'review',
        tag: 'Fukushu',
        summary: 'Kata Sulit · Flashcard SRS',
        tasks: [
          {
            id: 'sulit',
            key: makeKey(1, 'sulit'),
            title: 'Ulang Daftar Kata Sulit',
            subtitle:
              difficultCount > 0
                ? `${difficultCount} kata yang sering salah`
                : 'Bersihkan daftar kata yang masih ragu',
            actionLabel: 'Buka',
            action: { kind: 'simulasi', subTab: 'sulit' },
          },
          {
            id: 'fc_rev',
            key: makeKey(1, 'fc_rev'),
            title: 'Review Flashcard Part Acak',
            subtitle: 'Jaga ingatan jangka panjang sebelum ujian',
            actionLabel: 'Flashcard',
            action: { kind: 'flashcard-picker' },
          },
        ],
      },
      {
        dayIdx: 2,
        shortName: DAY_NAMES[2].short,
        fullName: DAY_NAMES[2].full,
        ...makeDateMeta(2),
        type: 'review',
        tag: 'Simulasi',
        summary: 'Simulasi Kotoba / Mix + Evaluasi',
        tasks: [
          {
            id: 'sim_mid',
            key: makeKey(2, 'sim_mid'),
            title: `Simulasi Kotoba ${levelUpper} / Mix`,
            subtitle: 'Kerjakan 1 paket simulasi dengan timer',
            actionLabel: 'Simulasi',
            action: { kind: 'simulasi', subTab: 'ujian' },
          },
          {
            id: 'riwayat',
            key: makeKey(2, 'riwayat'),
            title: 'Evaluasi Jawaban Salah',
            subtitle: 'Cek pembahasan & catat kata yang keliru',
            actionLabel: 'Riwayat',
            action: { kind: 'simulasi', subTab: 'riwayat' },
          },
        ],
      },
      {
        dayIdx: 3,
        shortName: DAY_NAMES[3].short,
        fullName: DAY_NAMES[3].full,
        ...makeDateMeta(3),
        type: 'review',
        tag: 'Fukushu',
        summary: `Flashcard SRS · ${chB ? `Ulang ${chB.label}` : 'Ulang Bunpou'}`,
        tasks: [
          {
            id: 'fc_due',
            key: makeKey(3, 'fc_due'),
            title: 'Fukushu Flashcard Jatuh Tempo',
            subtitle: 'Ulang kartu dengan interval terdekat',
            actionLabel: 'Flashcard',
            action: { kind: 'flashcard-picker' },
          },
          {
            id: 'bp_rev',
            key: makeKey(3, 'bp_rev'),
            title: chB ? `Ulang Bunpou ${chB.label}` : 'Ulang Bunpou Putaran 2',
            subtitle: chB ? `${stripFurigana(chB.title)} (${chB.grammarIds.length} pola)` : 'Review pola penting',
            actionLabel: 'Buka',
            action: chB
              ? {
                  kind: 'bunpou-chapter',
                  chapterNum: chB.num,
                  grammarId: chB.grammarIds[0],
                  scopedGrammarIds: chB.grammarIds,
                  scopeLabel: `Ulang ${chB.label}`,
                  taskKey: makeKey(3, 'bp_rev'),
                }
              : { kind: 'simulasi', subTab: 'ujian' },
            bunpouItems: chB
              ? buildBunpouItems(bunpouData, chB.num, chB.grammarIds, 1)
              : undefined,
          },
        ],
      },
      {
        dayIdx: 4,
        shortName: DAY_NAMES[4].short,
        fullName: DAY_NAMES[4].full,
        ...makeDateMeta(4),
        type: 'review',
        tag: 'Fukushu',
        summary: chB ? `Latihan Singkat ${chB.label} · Kata Sulit` : 'Latihan & Kata Sulit',
        tasks: [
          {
            id: 'bp_quiz',
            key: makeKey(4, 'bp_quiz'),
            title: chB ? `Latihan Singkat ${chB.label}` : 'Latihan Ulang Bunpou',
            subtitle: chB ? `${chB.shortQuiz.length} soal cepat uji pemahaman` : 'Latih pola yang masih tertukar',
            actionLabel: 'Latihan',
            action: chB
              ? { kind: 'bunpou-chapter', chapterNum: chB.num }
              : { kind: 'simulasi', subTab: 'ujian' },
          },
          {
            id: 'sulit',
            key: makeKey(4, 'sulit'),
            title: 'Review Kata Sulit',
            subtitle: 'Pastikan kesalahan minggu lalu tidak terulang',
            actionLabel: 'Buka',
            action: { kind: 'simulasi', subTab: 'sulit' },
          },
        ],
      },
      {
        dayIdx: 5,
        shortName: DAY_NAMES[5].short,
        fullName: DAY_NAMES[5].full,
        ...makeDateMeta(5),
        type: 'review',
        tag: 'Fukushu + Simulasi',
        summary: 'Simulasi Penuh + Evaluasi Skor',
        tasks: [
          {
            id: 'sim_end',
            key: makeKey(5, 'sim_end'),
            title: `Simulasi Penuh ${levelUpper} / Mix`,
            subtitle: 'Latihan kondisi ujian sebenarnya',
            actionLabel: 'Simulasi',
            action: { kind: 'simulasi', subTab: 'ujian' },
          },
          {
            id: 'hist_end',
            key: makeKey(5, 'hist_end'),
            title: 'Cek Perkembangan Skor',
            subtitle: 'Bandingkan skor di Riwayat Simulasi',
            actionLabel: 'Riwayat',
            action: { kind: 'simulasi', subTab: 'riwayat' },
          },
        ],
      },
      {
        dayIdx: 6,
        shortName: DAY_NAMES[6].short,
        fullName: DAY_NAMES[6].full,
        ...makeDateMeta(6),
        type: 'free',
        tag: 'Hari Bebas',
        summary: 'Libur / Fukushu opsional',
        tasks: sundayOptionalTasks,
      },
    ];

    return {
      weekNum,
      totalMaterialWeeks,
      totalKotobaWeeks,
      totalBunpouWeeks,
      totalExamWeeks,
      totalKotobaDays,
      totalBunpouChapters,
      totalBunpouGrammars,
      totalSimPackages,
      isReviewPhase: true,
      weekHeadline: `Fokus Fukushu & Simulasi ${levelUpper}`,
      weekDateRange,
      days,
    };
  }

  // Material learning phase: 2 Hari Kotoba + 1 Bab Bunpou per week
  const dayA = kotobaDayKeys[(weekNum - 1) * 2] ?? null;
  const dayB = kotobaDayKeys[(weekNum - 1) * 2 + 1] ?? null;
  const dispA = dayA !== null ? dayA + dayOffset : null;
  const dispB = dayB !== null ? dayB + dayOffset : null;

  const isBunpouReview = weekNum > totalBunpouChapters;
  const chapter =
    chapters.length > 0
      ? chapters[(weekNum - 1) % chapters.length]
      : null;

  const splitIds: [number[], number[], number[], number[]] = chapter
    ? splitGrammarIdsFor4Days(chapter.grammarIds)
    : [[], [], [], []];

  const pos0 = 1;
  const pos1 = pos0 + splitIds[0].length;
  const pos2 = pos1 + splitIds[1].length;
  const pos3 = pos2 + splitIds[2].length;

  const chLabel = chapter?.label || `Bab ${weekNum}`;
  const chTitleClean = chapter ? stripFurigana(chapter.title) : '';

  const headlineParts: string[] = [];
  if (dispA !== null && dispB !== null) {
    headlineParts.push(`${dayLabel} ${dispA}–${dispB}`);
  } else if (dispA !== null) {
    headlineParts.push(`${dayLabel} ${dispA}`);
  }
  if (chapter) {
    headlineParts.push(
      isBunpouReview ? `Ulang ${chLabel}` : `${chLabel} · ${chTitleClean}`
    );
  }

  const slot0Info =
    chapter && splitIds[0].length > 0
      ? formatGrammarSlot(
          bunpouData,
          splitIds[0],
          pos0,
          isBunpouReview ? `Ulang ${chLabel}` : chLabel
        )
      : null;
  const slot1Info =
    chapter && splitIds[1].length > 0
      ? formatGrammarSlot(
          bunpouData,
          splitIds[1],
          pos1,
          isBunpouReview ? `Ulang ${chLabel}` : chLabel
        )
      : null;
  const slot2Info =
    chapter && splitIds[2].length > 0
      ? formatGrammarSlot(
          bunpouData,
          splitIds[2],
          pos2,
          isBunpouReview ? `Ulang ${chLabel}` : chLabel
        )
      : null;
  const slot3Info =
    chapter && splitIds[3].length > 0
      ? formatGrammarSlot(
          bunpouData,
          splitIds[3],
          pos3,
          isBunpouReview ? `Ulang ${chLabel}` : chLabel,
          ` (${chLabel} tuntas!)`
        )
      : null;

  const dayAP1 = dayA !== null ? getPartRange(kotobaData, dayA, 1) : null;
  const dayAP2 = dayA !== null ? getPartRange(kotobaData, dayA, 2) : null;
  const dayBP1 = dayB !== null ? getPartRange(kotobaData, dayB, 1) : null;
  const dayBP2 = dayB !== null ? getPartRange(kotobaData, dayB, 2) : null;

  const quizALen = dayA !== null ? kotobaData?.quizzes[String(dayA)]?.length || 0 : 0;
  const quizBLen = dayB !== null ? kotobaData?.quizzes[String(dayB)]?.length || 0 : 0;

  const days: ScheduleDayPlan[] = [
    // H1
    {
      dayIdx: 0,
      shortName: DAY_NAMES[0].short,
      fullName: DAY_NAMES[0].full,
      ...makeDateMeta(0),
      type: 'study',
      tag: 'Materi Baru',
      summary: `${
        dispA !== null && dayAP1 ? `${dayLabel} ${dispA} (${dayAP1.start}–${dayAP1.end})` : 'Fukushu Kotoba'
      }${slot0Info ? ` · ${slot0Info.summaryShort}` : ''}`,
      tasks: [
        ...(dayA !== null && dispA !== null && dayAP1
          ? [
              {
                id: 'kt_a1',
                key: makeKey(0, 'kt_a1'),
                title: `Kotoba ${dayLabel} ${dispA} (no. ${dayAP1.start}–${dayAP1.end})`,
                subtitle: `${dayAP1.count} kata baru · centang hijau yg sudah hafal`,
                actionLabel: 'Buka',
                action: {
                  kind: 'kotoba' as const,
                  day: dayA,
                  range: {
                    start: dayAP1.start,
                    end: dayAP1.end,
                    label: `Target ${dayLabel} ${dispA}`,
                    taskKey: makeKey(0, 'kt_a1'),
                  },
                },
                wordRange: { start: dayAP1.start, end: dayAP1.end },
              },
              {
                id: 'fc_a1',
                key: makeKey(0, 'fc_a1'),
                title: `Flashcard ${dayLabel} ${dispA} · Part 1`,
                subtitle: `Uji hafalan ${dayAP1.count} kata (SRS)`,
                actionLabel: 'Mulai',
                action: { kind: 'flashcard-part' as const, day: dayA, part: 1 as const },
              },
            ]
          : []),
        ...(chapter && slot0Info
          ? [
              {
                id: 'bp_s0',
                key: makeKey(0, 'bp_s0'),
                title: slot0Info.title,
                subtitle: slot0Info.subtitle,
                actionLabel: 'Buka',
                action: {
                  kind: 'bunpou-chapter' as const,
                  chapterNum: chapter.num,
                  grammarId: splitIds[0][0],
                  scopedGrammarIds: splitIds[0],
                  scopeLabel: slot0Info.title,
                  taskKey: makeKey(0, 'bp_s0'),
                },
                bunpouItems: buildBunpouItems(bunpouData, chapter.num, splitIds[0], pos0),
              },
            ]
          : []),
      ],
    },
    // H2
    {
      dayIdx: 1,
      shortName: DAY_NAMES[1].short,
      fullName: DAY_NAMES[1].full,
      ...makeDateMeta(1),
      type: 'study',
      tag: 'Materi Baru',
      summary: `${
        dispA !== null && dayAP2 ? `${dayLabel} ${dispA} (${dayAP2.start}–${dayAP2.end})` : 'Fukushu Kotoba'
      }${slot1Info ? ` · ${slot1Info.summaryShort}` : ''}`,
      tasks: [
        ...(dayA !== null && dispA !== null && dayAP2
          ? [
              {
                id: 'kt_a2',
                key: makeKey(1, 'kt_a2'),
                title: `Kotoba ${dayLabel} ${dispA} (no. ${dayAP2.start}–${dayAP2.end})`,
                subtitle: `${dayAP2.count} kata baru · ${dayLabel} ${dispA} tuntas!`,
                actionLabel: 'Buka',
                action: {
                  kind: 'kotoba' as const,
                  day: dayA,
                  range: {
                    start: dayAP2.start,
                    end: dayAP2.end,
                    label: `Target ${dayLabel} ${dispA}`,
                    taskKey: makeKey(1, 'kt_a2'),
                  },
                },
                wordRange: { start: dayAP2.start, end: dayAP2.end },
              },
              {
                id: 'fc_a2',
                key: makeKey(1, 'fc_a2'),
                title: `Flashcard ${dayLabel} ${dispA} · Part 2`,
                subtitle: `Uji hafalan ${dayAP2.count} kata (SRS)`,
                actionLabel: 'Mulai',
                action: { kind: 'flashcard-part' as const, day: dayA, part: 2 as const },
              },
            ]
          : []),
        ...(chapter && slot1Info
          ? [
              {
                id: 'bp_s1',
                key: makeKey(1, 'bp_s1'),
                title: slot1Info.title,
                subtitle: slot1Info.subtitle,
                actionLabel: 'Buka',
                action: {
                  kind: 'bunpou-chapter' as const,
                  chapterNum: chapter.num,
                  grammarId: splitIds[1][0],
                  scopedGrammarIds: splitIds[1],
                  scopeLabel: slot1Info.title,
                  taskKey: makeKey(1, 'bp_s1'),
                },
                bunpouItems: buildBunpouItems(bunpouData, chapter.num, splitIds[1], pos1),
              },
            ]
          : []),
      ],
    },
    // H3: Fukushu + Simulasi / Latihan Otomatis
    {
      dayIdx: 2,
      shortName: DAY_NAMES[2].short,
      fullName: DAY_NAMES[2].full,
      ...makeDateMeta(2),
      type: 'review',
      tag: 'Fukushu + Simulasi',
      summary: `${
        dispA !== null ? `Fukushu ${dayLabel} ${dispA}` : 'Fukushu Kotoba'
      } + ${quizALen > 0 ? 'Simulasi' : 'Latihan Otomatis'}${chapter ? ` · Review ${chLabel}` : ''}`,
      tasks: [
        ...(dayA !== null && dispA !== null
          ? [
              {
                id: 'fk_a',
                key: makeKey(2, 'fk_a'),
                title: `Fukushu ${dayLabel} ${dispA}`,
                subtitle: `Ulang Flashcard ${dayLabel} ${dispA} & cek Kata Sulit`,
                actionLabel: 'Flashcard',
                action: { kind: 'flashcard-day' as const, day: dayA },
              },
            ]
          : []),
        buildSimTask(
          2,
          'sim_a',
          dayA,
          dispA,
          quizALen,
          'Kerjakan paket Simulasi Mix atau ulang skor terendah'
        ),
        ...(chapter
          ? [
              {
                id: 'bp_mid',
                key: makeKey(2, 'bp_mid'),
                title: `Fukushu Bunpou ${chLabel} (#1–#${splitIds[0].length + splitIds[1].length})`,
                subtitle: `Ulang ringkas ${splitIds[0].length + splitIds[1].length} pola setengah bab`,
                actionLabel: 'Buka',
                action: {
                  kind: 'bunpou-chapter' as const,
                  chapterNum: chapter.num,
                  grammarId: splitIds[0][0] ?? splitIds[1][0],
                  scopedGrammarIds: [...splitIds[0], ...splitIds[1]],
                  scopeLabel: `Fukushu ${chLabel} (#1–#${splitIds[0].length + splitIds[1].length})`,
                  taskKey: makeKey(2, 'bp_mid'),
                },
                bunpouItems: buildBunpouItems(
                  bunpouData,
                  chapter.num,
                  [...splitIds[0], ...splitIds[1]],
                  1
                ),
              },
            ]
          : []),
      ],
    },
    // H4
    {
      dayIdx: 3,
      shortName: DAY_NAMES[3].short,
      fullName: DAY_NAMES[3].full,
      ...makeDateMeta(3),
      type: 'study',
      tag: 'Materi Baru',
      summary: `${
        dispB !== null && dayBP1 ? `${dayLabel} ${dispB} (${dayBP1.start}–${dayBP1.end})` : 'Fukushu Kata Sulit'
      }${slot2Info ? ` · ${slot2Info.summaryShort}` : ''}`,
      tasks: [
        ...(dayB !== null && dispB !== null && dayBP1
          ? [
              {
                id: 'kt_b1',
                key: makeKey(3, 'kt_b1'),
                title: `Kotoba ${dayLabel} ${dispB} (no. ${dayBP1.start}–${dayBP1.end})`,
                subtitle: `${dayBP1.count} kata baru · centang hijau yg sudah hafal`,
                actionLabel: 'Buka',
                action: {
                  kind: 'kotoba' as const,
                  day: dayB,
                  range: {
                    start: dayBP1.start,
                    end: dayBP1.end,
                    label: `Target ${dayLabel} ${dispB}`,
                    taskKey: makeKey(3, 'kt_b1'),
                  },
                },
                wordRange: { start: dayBP1.start, end: dayBP1.end },
              },
              {
                id: 'fc_b1',
                key: makeKey(3, 'fc_b1'),
                title: `Flashcard ${dayLabel} ${dispB} · Part 1`,
                subtitle: `Uji hafalan ${dayBP1.count} kata (SRS)`,
                actionLabel: 'Mulai',
                action: { kind: 'flashcard-part' as const, day: dayB, part: 1 as const },
              },
            ]
          : [
              {
                id: 'fk_sulit_b',
                key: makeKey(3, 'fk_sulit_b'),
                title: 'Fukushu Kotoba & Kata Sulit',
                subtitle:
                  difficultCount > 0
                    ? `Review ${difficultCount} kata sulit tersimpan`
                    : 'Materi Kotoba minggu ini tinggal 1 hari',
                actionLabel: 'Buka',
                action: { kind: 'simulasi' as const, subTab: 'sulit' as const },
              },
            ]),
        ...(chapter && slot2Info
          ? [
              {
                id: 'bp_s2',
                key: makeKey(3, 'bp_s2'),
                title: slot2Info.title,
                subtitle: slot2Info.subtitle,
                actionLabel: 'Buka',
                action: {
                  kind: 'bunpou-chapter' as const,
                  chapterNum: chapter.num,
                  grammarId: splitIds[2][0],
                  scopedGrammarIds: splitIds[2],
                  scopeLabel: slot2Info.title,
                  taskKey: makeKey(3, 'bp_s2'),
                },
                bunpouItems: buildBunpouItems(bunpouData, chapter.num, splitIds[2], pos2),
              },
            ]
          : []),
      ],
    },
    // H5
    {
      dayIdx: 4,
      shortName: DAY_NAMES[4].short,
      fullName: DAY_NAMES[4].full,
      ...makeDateMeta(4),
      type: 'study',
      tag: 'Materi Baru',
      summary: `${
        dispB !== null && dayBP2 ? `${dayLabel} ${dispB} (${dayBP2.start}–${dayBP2.end})` : 'Flashcard Jatuh Tempo'
      }${slot3Info ? ` · ${slot3Info.summaryShort}` : ''}`,
      tasks: [
        ...(dayB !== null && dispB !== null && dayBP2
          ? [
              {
                id: 'kt_b2',
                key: makeKey(4, 'kt_b2'),
                title: `Kotoba ${dayLabel} ${dispB} (no. ${dayBP2.start}–${dayBP2.end})`,
                subtitle: `${dayBP2.count} kata baru · ${dayLabel} ${dispB} tuntas!`,
                actionLabel: 'Buka',
                action: {
                  kind: 'kotoba' as const,
                  day: dayB,
                  range: {
                    start: dayBP2.start,
                    end: dayBP2.end,
                    label: `Target ${dayLabel} ${dispB}`,
                    taskKey: makeKey(4, 'kt_b2'),
                  },
                },
                wordRange: { start: dayBP2.start, end: dayBP2.end },
              },
              {
                id: 'fc_b2',
                key: makeKey(4, 'fc_b2'),
                title: `Flashcard ${dayLabel} ${dispB} · Part 2`,
                subtitle: `Uji hafalan ${dayBP2.count} kata (SRS)`,
                actionLabel: 'Mulai',
                action: { kind: 'flashcard-part' as const, day: dayB, part: 2 as const },
              },
            ]
          : [
              {
                id: 'fk_due_b',
                key: makeKey(4, 'fk_due_b'),
                title: 'Fukushu Flashcard Jatuh Tempo',
                subtitle: 'Ulang kartu SRS sebelum masuk hari simulasi',
                actionLabel: 'Flashcard',
                action: { kind: 'flashcard-picker' as const },
              },
            ]),
        ...(chapter && slot3Info
          ? [
              {
                id: 'bp_s3',
                key: makeKey(4, 'bp_s3'),
                title: slot3Info.title,
                subtitle: slot3Info.subtitle,
                actionLabel: 'Buka',
                action: {
                  kind: 'bunpou-chapter' as const,
                  chapterNum: chapter.num,
                  grammarId: splitIds[3][0],
                  scopedGrammarIds: splitIds[3],
                  scopeLabel: slot3Info.title,
                  taskKey: makeKey(4, 'bp_s3'),
                },
                bunpouItems: buildBunpouItems(bunpouData, chapter.num, splitIds[3], pos3),
              },
            ]
          : []),
      ],
    },
    // H6: Fukushu Hari 2 + Simulasi / Latihan Otomatis + Latihan Singkat Bunpou
    {
      dayIdx: 5,
      shortName: DAY_NAMES[5].short,
      fullName: DAY_NAMES[5].full,
      ...makeDateMeta(5),
      type: 'review',
      tag: 'Fukushu + Simulasi',
      summary: `${
        dispB !== null
          ? `Fukushu ${dayLabel} ${dispB} + ${quizBLen > 0 ? 'Simulasi' : 'Latihan Otomatis'}`
          : `Fukushu Minggu ${weekNum} + Simulasi Mix`
      }${chapter ? ` · Quiz ${chLabel}` : ''}`,
      tasks: [
        {
          id: 'fk_b',
          key: makeKey(5, 'fk_b'),
          title:
            dispB !== null
              ? `Fukushu ${dayLabel} ${dispB}`
              : `Fukushu Kotoba Minggu ${weekNum}`,
          subtitle:
            dispB !== null
              ? `Ulang Flashcard ${dayLabel} ${dispB} & cek Kata Sulit`
              : 'Ulang Flashcard jatuh tempo & cek Kata Sulit',
          actionLabel: 'Flashcard',
          action:
            dayB !== null
              ? { kind: 'flashcard-day', day: dayB }
              : { kind: 'flashcard-picker' },
        },
        buildSimTask(
          5,
          'sim_b',
          dayB,
          dispB,
          quizBLen,
          'Uji gabungan materi dengan Simulasi Mix'
        ),
        ...(chapter
          ? [
              {
                id: 'bp_quiz',
                key: makeKey(5, 'bp_quiz'),
                title: `Latihan Singkat Bunpou ${chLabel}`,
                subtitle: `${chapter.shortQuiz.length} soal uji pemahaman ${chLabel}`,
                actionLabel: 'Latihan',
                action: { kind: 'bunpou-chapter' as const, chapterNum: chapter.num },
              },
            ]
          : []),
      ],
    },
    // H7: Hari Bebas
    {
      dayIdx: 6,
      shortName: DAY_NAMES[6].short,
      fullName: DAY_NAMES[6].full,
      ...makeDateMeta(6),
      type: 'free',
      tag: 'Hari Bebas',
      summary: 'Libur / Fukushu / Simulasi',
      tasks: sundayOptionalTasks,
    },
  ];

  return {
    weekNum,
    totalMaterialWeeks,
    totalKotobaWeeks,
    totalBunpouWeeks,
    totalExamWeeks,
    totalKotobaDays,
    totalBunpouChapters,
    totalBunpouGrammars,
    totalSimPackages,
    isReviewPhase: false,
    weekHeadline: headlineParts.join(' · ') || `Target JLPT ${levelUpper}`,
    weekDateRange,
    days,
  };
}
