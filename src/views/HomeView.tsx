import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronRight,
  Layers,
  Lock,
  Trophy,
} from 'lucide-react';
import type {
  BunpouDataset,
  DatasetKey,
  JlptLevel,
  KotobaDataset,
  N4Mode,
  StudyMode,
  TargetJlptConfig,
} from '../types';
import {
  calcAutoPace,
  calcDaysLeft,
  formatShortDateId,
} from '../services/jlptTarget';

interface HomeViewProps {
  mode: StudyMode;
  level: JlptLevel;
  n4Mode: N4Mode;
  datasetKey: DatasetKey;
  kotobaData: KotobaDataset | null;
  bunpouData: BunpouDataset | null;
  learnedMap: Record<string, number[]>;
  targetConfig: TargetJlptConfig;
  targetStats: { total: number; learned: number };
  todayLearnedCount: number;
  dailySessionWords?: number;
  flashcardMasteredCount: number;
  difficultCount: number;
  historyCount: number;
  onChangeMode: (m: StudyMode) => void;
  onChangeLevel: (lv: JlptLevel) => void;
  onChangeN4Mode: (m: N4Mode) => void;
  onLockedTap: (lv: 'N5' | 'N1') => void;
  onOpenTargetModal: () => void;
  onOpenFlashcardPicker: () => void;
  onOpenDay: (dayNum: number) => void;
  onOpenBunpouChapter: (chapterNum: number) => void;
  onOpenDifficult: () => void;
  onOpenHistory: () => void;
}

const RING_RADIUS = 32;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function HomeView({
  mode,
  level,
  n4Mode,
  kotobaData,
  bunpouData,
  learnedMap,
  targetConfig,
  targetStats,
  todayLearnedCount,
  dailySessionWords,
  flashcardMasteredCount,
  difficultCount,
  historyCount,
  onChangeMode,
  onChangeLevel,
  onChangeN4Mode,
  onLockedTap,
  onOpenTargetModal,
  onOpenFlashcardPicker,
  onOpenDay,
  onOpenBunpouChapter,
  onOpenDifficult,
  onOpenHistory,
}: HomeViewProps) {
  const daysLeft = calcDaysLeft(targetConfig.targetDate);
  const remainingTarget = Math.max(0, targetStats.total - targetStats.learned);
  const autoPace = calcAutoPace(remainingTarget, daysLeft);
  const dailyGoal = Math.max(
    1,
    targetConfig.customPace ?? dailySessionWords ?? (autoPace || 50)
  );
  const dailyPct = Math.min(100, Math.round((todayLearnedCount / dailyGoal) * 100));

  const dayKeys = kotobaData
    ? Object.keys(kotobaData.days).sort((a, b) => Number(a) - Number(b))
    : [];
  const totalWords = kotobaData
    ? dayKeys.reduce((acc, k) => acc + kotobaData.days[k].length, 0)
    : 0;
  const totalLearned = Object.values(learnedMap).reduce((acc, arr) => acc + arr.length, 0);
  const overallPct = totalWords > 0 ? Math.round((totalLearned / totalWords) * 100) : 0;

  const nextDayKey = dayKeys.find(
    (dk) => (learnedMap[dk]?.length || 0) < (kotobaData?.days[dk]?.length || 0)
  );
  const nextDayNum = nextDayKey ? Number(nextDayKey) : 1;
  const nextDayLabel = `${kotobaData?.dayLabel || 'Hari'} ${
    nextDayNum + (kotobaData?.dayOffset || 0)
  }`;

  const bunpouChapters = bunpouData?.chapters || [];
  const totalGrammars = bunpouData ? Object.keys(bunpouData.grammars).length : 0;

  const targetOverallPct = Math.min(
    100,
    Math.round((targetStats.learned / Math.max(1, targetStats.total)) * 100)
  );
  const ringPct = mode === 'kotoba' ? dailyPct : targetOverallPct;
  const ringDashOffset = RING_CIRCUMFERENCE * (1 - ringPct / 100);

  return (
    <div className="px-[14px] pt-3 pb-6 space-y-3.5">
      {/* 1. Pill Mode Switcher + Level Pills */}
      <div className="space-y-2.5">
        <div className="p-1 rounded-full bg-subtle border border-line flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeMode('kotoba')}
            className={`flex-1 py-2 rounded-full text-xs font-bold transition ${
              mode === 'kotoba'
                ? 'bg-surface text-ink shadow-sm'
                : 'text-muted hover:text-ink'
            }`}
          >
            Kotoba
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('bunpou')}
            className={`flex-1 py-2 rounded-full text-xs font-bold transition ${
              mode === 'bunpou'
                ? 'bg-surface text-ink shadow-sm'
                : 'text-muted hover:text-ink'
            }`}
          >
            Bunpou
          </button>
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          <button
            type="button"
            onClick={() => onLockedTap('N5')}
            className="py-1.5 rounded-full text-xs font-semibold bg-subtle text-muted border border-transparent opacity-75 flex items-center justify-center gap-1"
            aria-label="N5 terkunci"
          >
            <Lock className="w-3 h-3 shrink-0" />
            <span>N5</span>
          </button>
          {(['n4', 'n3', 'n2'] as JlptLevel[]).map((lv) => {
            const active = level === lv;
            return (
              <button
                key={lv}
                type="button"
                onClick={() => onChangeLevel(lv)}
                className={`py-1.5 rounded-full text-xs font-bold border transition ${
                  active
                    ? 'bg-navy text-navy-text border-navy'
                    : 'bg-surface text-ink border-line'
                }`}
              >
                {lv.toUpperCase()}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => onLockedTap('N1')}
            className="py-1.5 rounded-full text-xs font-semibold bg-subtle text-muted border border-transparent opacity-75 flex items-center justify-center gap-1"
            aria-label="N1 terkunci"
          >
            <Lock className="w-3 h-3 shrink-0" />
            <span>N1</span>
          </button>
        </div>

        {mode === 'kotoba' && level === 'n4' && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onChangeN4Mode('minna')}
              className={`py-1.5 rounded-full text-xs font-semibold border transition ${
                n4Mode === 'minna'
                  ? 'bg-primary-soft text-accent border-primary'
                  : 'bg-surface text-muted border-line'
              }`}
            >
              Minna (Bab 26–50)
            </button>
            <button
              type="button"
              onClick={() => onChangeN4Mode('egg')}
              className={`py-1.5 rounded-full text-xs font-semibold border transition ${
                n4Mode === 'egg'
                  ? 'bg-primary-soft text-accent border-primary'
                  : 'bg-surface text-muted border-line'
              }`}
            >
              Egg (Hari 1–15)
            </button>
          </div>
        )}
      </div>

      {/* 2. Focal High-Contrast Hero Card (SVG Progress Ring + Pill CTA) */}
      <section className="rounded-[22px] p-4 border bg-[var(--hero-bg)] border-[var(--hero-border)] text-[var(--hero-ink)] shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--hero-chip-bg)] text-[10.5px] font-semibold tabular-nums whitespace-nowrap">
              Target JLPT {targetConfig.level.toUpperCase()} · H-{daysLeft}
            </span>

            {mode === 'kotoba' ? (
              <div className="space-y-0.5">
                <div className="flex items-baseline gap-1.5 flex-wrap">
                  <span className="text-[24px] font-extrabold tabular-nums leading-tight">
                    {todayLearnedCount} / {dailyGoal}
                  </span>
                  <span className="text-xs font-medium text-[var(--hero-muted)]">
                    kata hari ini
                  </span>
                </div>
                <p className="text-[11px] text-[var(--hero-muted)] leading-snug tabular-nums">
                  {totalLearned.toLocaleString('id-ID')} dari{' '}
                  {totalWords.toLocaleString('id-ID')} hafal ({overallPct}%) ·{' '}
                  {formatShortDateId(targetConfig.targetDate)}
                </p>
              </div>
            ) : (
              <div className="space-y-0.5">
                <div className="flex items-baseline gap-1.5 flex-wrap">
                  <span className="text-[24px] font-extrabold tabular-nums leading-tight">
                    {totalGrammars} Pola
                  </span>
                  <span className="text-xs font-medium text-[var(--hero-muted)]">
                    {bunpouChapters.length} Bab {level.toUpperCase()}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--hero-muted)] leading-snug">
                  Target JLPT {targetConfig.level.toUpperCase()} ·{' '}
                  {formatShortDateId(targetConfig.targetDate)}
                </p>
              </div>
            )}

            <div className="flex items-center gap-2 pt-0.5 flex-wrap">
              <button
                type="button"
                onClick={() =>
                  mode === 'kotoba'
                    ? onOpenDay(nextDayNum)
                    : onOpenBunpouChapter(bunpouChapters[0]?.num || 1)
                }
                className="px-3.5 py-1.5 rounded-full bg-[var(--hero-cta-bg)] text-[var(--hero-cta-ink)] text-xs font-bold inline-flex items-center gap-1 active:scale-95 transition whitespace-nowrap"
              >
                <span>
                  {mode === 'kotoba'
                    ? `Lanjut ${nextDayLabel}`
                    : `Mulai Bab ${bunpouChapters[0]?.num || 1}`}
                </span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={2.5} />
              </button>
              <button
                type="button"
                onClick={onOpenTargetModal}
                className="px-2.5 py-1.5 rounded-full bg-[var(--hero-chip-bg)] text-[var(--hero-ink)] text-[11px] font-semibold active:opacity-80 transition whitespace-nowrap"
              >
                Atur Target
              </button>
            </div>
          </div>

          <div className="relative w-[78px] h-[78px] shrink-0">
            <svg
              viewBox="0 0 80 80"
              className="w-full h-full -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="40"
                cy="40"
                r={RING_RADIUS}
                fill="none"
                stroke="var(--hero-track)"
                strokeWidth="7"
              />
              <circle
                cx="40"
                cy="40"
                r={RING_RADIUS}
                fill="none"
                stroke="var(--hero-accent)"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={ringDashOffset}
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[15px] font-extrabold tabular-nums leading-none">
                {ringPct}%
              </span>
              <span className="text-[9.5px] text-[var(--hero-muted)] mt-0.5 leading-none">
                {mode === 'kotoba' ? 'Hari ini' : 'Target'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Compact Summary Strip */}
      {mode === 'kotoba' ? (
        <div className="ocean-card grid grid-cols-3 divide-x divide-line overflow-hidden">
          <div className="py-3 px-2 text-center">
            <div className="text-lg font-extrabold text-ink tabular-nums leading-tight">
              {totalWords.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-muted mt-0.5">Total Kata</div>
          </div>
          <div className="py-3 px-2 text-center">
            <div className="text-lg font-extrabold text-ink tabular-nums leading-tight">
              {dayKeys.length}
            </div>
            <div className="text-[11px] text-muted mt-0.5">
              {kotobaData?.dayLabel || 'Hari'}
            </div>
          </div>
          <div className="py-3 px-2 text-center">
            <div className="text-lg font-extrabold text-ink tabular-nums leading-tight">
              {totalLearned.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] text-muted mt-0.5">Hafal</div>
          </div>
        </div>
      ) : (
        <div className="ocean-card grid grid-cols-2 divide-x divide-line overflow-hidden">
          <div className="py-3 px-2 text-center">
            <div className="text-lg font-extrabold text-ink tabular-nums leading-tight">
              {totalGrammars}
            </div>
            <div className="text-[11px] text-muted mt-0.5">Total Pola</div>
          </div>
          <div className="py-3 px-2 text-center">
            <div className="text-lg font-extrabold text-ink tabular-nums leading-tight">
              {bunpouChapters.length}
            </div>
            <div className="text-[11px] text-muted mt-0.5">Total Bab</div>
          </div>
        </div>
      )}

      {/* 4. Bento Quick-Action Cards */}
      <div className="space-y-2.5">
        {mode === 'kotoba' && (
          <button
            type="button"
            onClick={onOpenFlashcardPicker}
            className="ocean-card w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:scale-[0.99] transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-2xl bg-primary-soft text-accent flex items-center justify-center shrink-0">
                <Layers className="w-5 h-5" strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-bold text-ink leading-tight">
                  Flashcard SRS
                </div>
                <div className="text-[11px] text-muted truncate mt-0.5 tabular-nums">
                  {flashcardMasteredCount > 0
                    ? `${flashcardMasteredCount.toLocaleString('id-ID')} kata dikuasai`
                    : 'Latihan ingat cepat per Hari & Part'}
                </div>
              </div>
            </div>
            <span className="w-7 h-7 rounded-full bg-subtle text-muted flex items-center justify-center shrink-0">
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onOpenDifficult}
            className="ocean-card p-3.5 text-left flex flex-col justify-between gap-2.5 active:scale-[0.98] transition"
          >
            <div className="flex items-center justify-between">
              <span className="w-8 h-8 rounded-xl bg-danger-soft text-danger flex items-center justify-center shrink-0">
                <AlertCircle className="w-4 h-4" strokeWidth={2.2} />
              </span>
              <ChevronRight className="w-4 h-4 text-muted" />
            </div>
            <div>
              <div className="text-xl font-extrabold text-ink tabular-nums leading-none">
                {difficultCount}
              </div>
              <div className="text-xs font-bold text-ink mt-1">Kata Sulit</div>
              <div className="text-[10.5px] text-muted">Perlu diulang</div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenHistory}
            className="ocean-card p-3.5 text-left flex flex-col justify-between gap-2.5 active:scale-[0.98] transition"
          >
            <div className="flex items-center justify-between">
              <span className="w-8 h-8 rounded-xl bg-success-soft text-success flex items-center justify-center shrink-0">
                <Trophy className="w-4 h-4" strokeWidth={2.2} />
              </span>
              <ChevronRight className="w-4 h-4 text-muted" />
            </div>
            <div>
              <div className="text-xl font-extrabold text-ink tabular-nums leading-none">
                {historyCount}
              </div>
              <div className="text-xs font-bold text-ink mt-1">Riwayat Skor</div>
              <div className="text-[10.5px] text-muted">Hasil simulasi</div>
            </div>
          </button>
        </div>
      </div>

      {/* 5. Materi Section */}
      <div className="flex items-center justify-between pt-1 px-0.5">
        <h2 className="text-sm font-extrabold text-ink">
          Materi {level.toUpperCase()}
        </h2>
        <span className="px-2.5 py-0.5 rounded-full bg-subtle text-[11px] font-semibold text-muted tabular-nums">
          {mode === 'kotoba'
            ? `${dayKeys.length} ${kotobaData?.dayLabel || 'Hari'}`
            : `${bunpouChapters.length} Bab`}
        </span>
      </div>

      {mode === 'kotoba' ? (
        <div className="grid grid-cols-2 gap-2.5">
          {dayKeys.map((dk) => {
            const dNum = Number(dk);
            const wordsCount = kotobaData?.days[dk]?.length || 0;
            const learnedCount = learnedMap[dk]?.length || 0;
            const pct = wordsCount > 0 ? Math.round((learnedCount / wordsCount) * 100) : 0;
            const label = `${kotobaData?.dayLabel || 'Hari'} ${dNum + (kotobaData?.dayOffset || 0)}`;
            return (
              <button
                key={dk}
                type="button"
                onClick={() => onOpenDay(dNum)}
                className="ocean-card p-3.5 text-left space-y-2.5 active:scale-[0.98] transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-extrabold text-ink">{label}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums ${
                      pct > 0 ? 'bg-primary-soft text-accent' : 'bg-subtle text-muted'
                    }`}
                  >
                    {pct}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-subtle overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-muted tabular-nums">
                  <span>
                    {learnedCount}/{wordsCount} kata
                  </span>
                  {pct >= 100 ? (
                    <Check className="w-3.5 h-3.5 text-success stroke-[3]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="ocean-card divide-y divide-line overflow-hidden">
          {bunpouChapters.map((ch) => (
            <button
              key={ch.num}
              type="button"
              onClick={() => onOpenBunpouChapter(ch.num)}
              className="w-full px-3.5 py-3 text-left flex items-center justify-between gap-3 active:bg-subtle transition"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <span className="w-9 h-9 rounded-2xl bg-primary-soft text-accent text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                  {String(ch.num).padStart(2, '0')}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-bold text-ink truncate">
                    {ch.label} · {ch.title}
                  </div>
                  <div className="text-[11px] text-muted truncate mt-0.5">{ch.desc}</div>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-subtle inline-flex items-center gap-0.5 text-[10.5px] font-bold text-muted shrink-0 tabular-nums">
                <span>{ch.grammarIds.length} pola</span>
                <ChevronRight className="w-3 h-3" />
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
