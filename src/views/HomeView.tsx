import { Lock, BookOpen, Calendar, BadgeCheck, Layers, AlertCircle, History } from 'lucide-react';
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
  const dailyGoal = Math.max(1, targetConfig.customPace ?? (autoPace || 15));
  const dailyPct = Math.min(100, Math.round((todayLearnedCount / dailyGoal) * 100));

  const dayKeys = kotobaData
    ? Object.keys(kotobaData.days).sort((a, b) => Number(a) - Number(b))
    : [];
  const totalWords = kotobaData
    ? dayKeys.reduce((acc, k) => acc + kotobaData.days[k].length, 0)
    : 0;
  const totalLearned = Object.values(learnedMap).reduce((acc, arr) => acc + arr.length, 0);

  const bunpouChapters = bunpouData?.chapters || [];
  const totalGrammars = bunpouData ? Object.keys(bunpouData.grammars).length : 0;

  return (
    <div className="px-[14px] pt-2 pb-6 space-y-3.5">
      {/* Segmented Mode Pill: Kotoba | Bunpou */}
      <div className="p-1 rounded-full bg-surface border border-line flex items-center">
        <button
          type="button"
          onClick={() => onChangeMode('kotoba')}
          className={`flex-1 py-2.5 rounded-full text-sm font-bold transition ${
            mode === 'kotoba'
              ? 'bg-primary text-white shadow-sm'
              : 'text-muted hover:text-ink'
          }`}
        >
          Kotoba
        </button>
        <button
          type="button"
          onClick={() => onChangeMode('bunpou')}
          className={`flex-1 py-2.5 rounded-full text-sm font-bold transition ${
            mode === 'bunpou'
              ? 'bg-primary text-white shadow-sm'
              : 'text-muted hover:text-ink'
          }`}
        >
          Bunpou
        </button>
      </div>

      {/* Level Pills Row: 🔒 N5, N4, N3, N2, 🔒 N1 */}
      <div className="flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => onLockedTap('N5')}
          className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-subtle text-muted border border-line opacity-80"
          aria-label="N5 terkunci"
        >
          <Lock className="w-3 h-3" />
          <span>N5</span>
        </button>
        {(['n4', 'n3', 'n2'] as JlptLevel[]).map((lv) => {
          const active = level === lv;
          return (
            <button
              key={lv}
              type="button"
              onClick={() => onChangeLevel(lv)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${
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
          className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-subtle text-muted border border-line opacity-80"
          aria-label="N1 terkunci"
        >
          <Lock className="w-3 h-3" />
          <span>N1</span>
        </button>
      </div>

      {/* N4 Sub-mode Switcher (visible immediately when N4 + Kotoba) */}
      {mode === 'kotoba' && level === 'n4' && (
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => onChangeN4Mode('minna')}
            className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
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
            className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
              n4Mode === 'egg'
                ? 'bg-primary-soft text-accent border-primary'
                : 'bg-surface text-muted border-line'
            }`}
          >
            Egg (Hari 1–15)
          </button>
        </div>
      )}

      {/* Compact White Target JLPT Card */}
      <div className="ocean-card px-4 py-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[13.5px] font-bold text-ink truncate">
            Target JLPT {targetConfig.level.toUpperCase()} · {formatShortDateId(targetConfig.targetDate)}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-primary-soft text-accent tabular-nums">
              H-{daysLeft}
            </span>
            <button
              type="button"
              onClick={onOpenTargetModal}
              className="text-xs font-bold text-primary hover:opacity-80"
            >
              Ubah
            </button>
          </div>
        </div>
        <div className="h-2 rounded-full bg-subtle overflow-hidden">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${Math.max(todayLearnedCount > 0 ? 4 : 0, dailyPct)}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[11.5px] text-muted tabular-nums">
          <span>
            Hari ini: {todayLearnedCount} / {dailyGoal} kata
          </span>
          <span>{dailyPct}%</span>
        </div>
      </div>

      {/* 2x2 Summary Stat Cards */}
      {mode === 'kotoba' ? (
        <div className="grid grid-cols-2 gap-3">
          <div className="ocean-card p-3.5">
            <div className="text-2xl font-extrabold text-ink tabular-nums leading-tight">
              {totalWords.toLocaleString('id-ID')}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted mt-1.5">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Total Kata</span>
            </div>
          </div>
          <div className="ocean-card p-3.5">
            <div className="text-2xl font-extrabold text-ink tabular-nums leading-tight">
              {dayKeys.length}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted mt-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>{kotobaData?.dayLabel || 'Hari'}</span>
            </div>
          </div>
          <div className="ocean-card p-3.5">
            <div className="text-2xl font-extrabold text-ink tabular-nums leading-tight">
              {totalLearned.toLocaleString('id-ID')}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted mt-1.5">
              <BadgeCheck className="w-3.5 h-3.5" />
              <span>Hafal</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenFlashcardPicker}
            className="ocean-card p-3.5 text-left active:scale-[0.98] transition"
          >
            <div className="text-[22px] font-extrabold text-primary leading-tight">
              Flashcard
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted mt-1.5">
              <Layers className="w-3.5 h-3.5" />
              <span>
                {flashcardMasteredCount > 0
                  ? `${flashcardMasteredCount.toLocaleString('id-ID')} dikuasai`
                  : 'Pilih Hari · Part'}
              </span>
            </div>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <div className="ocean-card p-3.5">
            <div className="text-2xl font-extrabold text-ink tabular-nums leading-tight">
              {totalGrammars}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted mt-1.5">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Total Pola</span>
            </div>
          </div>
          <div className="ocean-card p-3.5">
            <div className="text-2xl font-extrabold text-ink tabular-nums leading-tight">
              {bunpouChapters.length}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted mt-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>Total Bab</span>
            </div>
          </div>
        </div>
      )}

      {/* Quick Access Strip: Kata Sulit & Riwayat Skor */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onOpenDifficult}
          className="ocean-card px-3 py-2.5 flex items-center justify-between gap-2 active:scale-[0.98] transition"
        >
          <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
            <AlertCircle className="w-4 h-4 text-danger" />
            Kata Sulit
          </span>
          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-danger-soft text-danger tabular-nums">
            {difficultCount}
          </span>
        </button>
        <button
          type="button"
          onClick={onOpenHistory}
          className="ocean-card px-3 py-2.5 flex items-center justify-between gap-2 active:scale-[0.98] transition"
        >
          <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
            <History className="w-4 h-4 text-accent" />
            Riwayat Skor
          </span>
          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-primary-soft text-accent tabular-nums">
            {historyCount}
          </span>
        </button>
      </div>

      {/* Materi Section */}
      <div className="flex items-center justify-between pt-1">
        <h2 className="text-base font-extrabold text-ink">
          Materi {level.toUpperCase()}
        </h2>
        <span className="text-xs font-bold text-muted">
          {mode === 'kotoba'
            ? `${dayKeys.length} ${kotobaData?.dayLabel || 'Hari'} terbuka`
            : `${bunpouChapters.length} Bab terbuka`}
        </span>
      </div>

      {mode === 'kotoba' ? (
        <div className="grid grid-cols-2 gap-3">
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
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[15px] font-bold text-ink">{label}</span>
                  {dNum === 1 && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-primary-soft text-accent">
                      Buka
                    </span>
                  )}
                </div>
                <div className="h-2 rounded-full bg-subtle overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="text-xs text-muted tabular-nums">
                  {pct === 100 ? '100% Selesai' : `${pct}% · ${wordsCount} kata`}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2.5">
          {bunpouChapters.map((ch) => (
            <button
              key={ch.num}
              type="button"
              onClick={() => onOpenBunpouChapter(ch.num)}
              className="ocean-card w-full p-3.5 text-left flex items-center justify-between gap-3 active:scale-[0.99] transition"
            >
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-accent">{ch.label}</div>
                <div className="text-sm font-bold text-ink truncate">{ch.title}</div>
                <div className="text-xs text-muted truncate mt-0.5">{ch.desc}</div>
              </div>
              <span className="text-[11px] font-bold px-2 py-1 rounded-full bg-primary-soft text-accent shrink-0">
                {ch.grammarIds.length} pola
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
