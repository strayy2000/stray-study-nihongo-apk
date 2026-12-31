import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Volume2, Check, Search, Layers, ChevronDown, ChevronUp } from 'lucide-react';
import type { DatasetKey, KotobaDataset, KotobaWord } from '../types';
import type { KotobaSessionFilter } from '../services/studySchedule';
import { speakJapanese } from '../services/tts';

interface KotobaViewProps {
  datasetKey: DatasetKey;
  data: KotobaDataset | null;
  selectedDay: number;
  learnedMap: Record<string, number[]>;
  difficultKeys: Set<string>;
  ttsRate: 1.0 | 0.8;
  sessionFilter?: KotobaSessionFilter | null;
  isSessionDone?: boolean;
  onChangeDay: (d: number) => void;
  onToggleLearned: (day: number, no: number) => void;
  /** Clicking a vocabulary row MUST open flashcard directly on BACK SIDE (contoh kalimat)! */
  onOpenWordExamples: (words: KotobaWord[], index: number, day: number) => void;
  onOpenDayFlashcard: (words: KotobaWord[], day: number) => void;
  onOpenSessionFlashcard?: (words: KotobaWord[], day: number, title: string, part: 1 | 2) => void;
  onClearSessionFilter?: () => void;
  onBackToTarget?: () => void;
  onToggleSessionDone?: () => void;
  onOpenGlobalSearch: () => void;
}

export function KotobaView({
  datasetKey,
  data,
  selectedDay,
  learnedMap,
  difficultKeys,
  ttsRate,
  sessionFilter,
  isSessionDone = false,
  onChangeDay,
  onToggleLearned,
  onOpenWordExamples,
  onOpenDayFlashcard,
  onOpenSessionFlashcard,
  onClearSessionFilter,
  onBackToTarget,
  onToggleSessionDone,
  onOpenGlobalSearch,
}: KotobaViewProps) {
  const [localQuery, setLocalQuery] = useState('');
  const [showMeaning, setShowMeaning] = useState(false);
  const [hideReading, setHideReading] = useState(false);
  const [unlearnedOpen, setUnlearnedOpen] = useState(false);
  const [revealedNos, setRevealedNos] = useState<Record<number, boolean>>({});

  // Reset per-row expanded states when switching day, dataset, or global display switches
  useEffect(() => {
    setRevealedNos({});
  }, [selectedDay, datasetKey, showMeaning, hideReading]);

  const dayKeys = useMemo(
    () => (data ? Object.keys(data.days).sort((a, b) => Number(a) - Number(b)) : []),
    [data]
  );

  const dayWords = useMemo(
    () => data?.days[String(selectedDay)] || [],
    [data, selectedDay]
  );

  const hasSessionFilter = Boolean(sessionFilter && sessionFilter.day === selectedDay);

  const activeWords = useMemo(() => {
    if (hasSessionFilter && sessionFilter) {
      return dayWords.filter(
        (w) => w.no >= sessionFilter.start && w.no <= sessionFilter.end
      );
    }
    return dayWords;
  }, [dayWords, hasSessionFilter, sessionFilter]);

  const learnedSet = useMemo(
    () => new Set(learnedMap[String(selectedDay)] || []),
    [learnedMap, selectedDay]
  );

  const scopedLearnedCount = useMemo(
    () => activeWords.reduce((acc, w) => acc + (learnedSet.has(w.no) ? 1 : 0), 0),
    [activeWords, learnedSet]
  );

  const unlearnedWords = useMemo(
    () => activeWords.filter((w) => !learnedSet.has(w.no)).sort((a, b) => a.no - b.no),
    [activeWords, learnedSet]
  );

  const filteredWords = useMemo(() => {
    const q = localQuery.trim().toLowerCase();
    if (!q) return activeWords;
    return activeWords.filter(
      (w) =>
        String(w.no).includes(q) ||
        w.word.toLowerCase().includes(q) ||
        w.reading.toLowerCase().includes(q) ||
        w.meaning.toLowerCase().includes(q)
    );
  }, [activeWords, localQuery]);

  const pct =
    activeWords.length > 0 ? Math.round((scopedLearnedCount / activeWords.length) * 100) : 0;
  const dayTitle = `${data?.dayLabel || 'Hari'} ${selectedDay + (data?.dayOffset || 0)}`;

  function openExamples(wordNo: number) {
    const idx = activeWords.findIndex((x) => x.no === wordNo);
    onOpenWordExamples(activeWords, Math.max(0, idx), selectedDay);
  }

  function handleFlashcardClick() {
    if (hasSessionFilter && sessionFilter && onOpenSessionFlashcard) {
      const cut = Math.ceil(Math.max(1, dayWords.length) / 2);
      const part: 1 | 2 = sessionFilter.start <= cut ? 1 : 2;
      onOpenSessionFlashcard(
        activeWords,
        selectedDay,
        `${dayTitle} · ${sessionFilter.label} (${sessionFilter.start}–${sessionFilter.end})`,
        part
      );
      return;
    }
    onOpenDayFlashcard(dayWords, selectedDay);
  }

  function toggleRowReveal(wordNo: number) {
    setRevealedNos((prev) => ({ ...prev, [wordNo]: !prev[wordNo] }));
  }

  return (
    <div className="px-[14px] pt-2 pb-6 space-y-3">
      {/* Session Filter Banner (when opened from Target Jadwal) */}
      {hasSessionFilter && sessionFilter && (
        <div className="rounded-[18px] p-3.5 border bg-[var(--hero-bg)] border-[var(--hero-border)] text-[var(--hero-ink)] space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--hero-accent)]">
                Target Harian · {activeWords.length} Kata
              </div>
              <div className="text-sm font-extrabold leading-tight mt-0.5 truncate">
                {sessionFilter.label} · No. {sessionFilter.start}–{sessionFilter.end}
                {sessionFilter.time ? ` · ${sessionFilter.time}` : ''}
              </div>
            </div>
            {onBackToTarget && (
              <button
                type="button"
                onClick={onBackToTarget}
                className="px-2.5 py-1 rounded-full bg-[var(--hero-chip-bg)] text-[var(--hero-ink)] text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 active:opacity-80"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Target</span>
              </button>
            )}
          </div>
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/15 flex-wrap">
            {sessionFilter.taskKey && onToggleSessionDone ? (
              <button
                type="button"
                onClick={onToggleSessionDone}
                className={`px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 transition active:scale-95 ${
                  isSessionDone
                    ? 'bg-emerald-500 text-white'
                    : 'bg-[var(--hero-cta-bg)] text-[var(--hero-cta-ink)]'
                }`}
              >
                <Check className="w-3 h-3 stroke-[3]" />
                <span>{isSessionDone ? 'Sesi Selesai' : 'Tandai Selesai'}</span>
              </button>
            ) : (
              <span className="text-[11px] text-[var(--hero-muted)]">
                Fokus {activeWords.length} kata sesuai jadwal
              </span>
            )}
            {onClearSessionFilter && (
              <button
                type="button"
                onClick={onClearSessionFilter}
                className="px-2.5 py-1 rounded-full bg-[var(--hero-chip-bg)] text-[var(--hero-ink)] text-[11px] font-semibold active:opacity-80 whitespace-nowrap"
              >
                Lihat semua ({dayWords.length})
              </button>
            )}
          </div>
        </div>
      )}

      {/* 1. Section Header Row */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-extrabold text-ink leading-tight">{dayTitle}</h2>
        <button
          type="button"
          onClick={handleFlashcardClick}
          className="px-3.5 py-2 rounded-full bg-primary text-white text-xs font-bold flex items-center gap-1.5 shrink-0 active:scale-[0.98] transition shadow-sm"
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Flashcard</span>
        </button>
      </div>

      {/* 2. 2-Column Toolbar: Day Select + Search */}
      <div className="grid grid-cols-2 gap-2">
        <select
          value={selectedDay}
          onChange={(e) => onChangeDay(Number(e.target.value))}
          className="w-full min-w-0 px-3 py-2.5 rounded-2xl bg-surface border border-line text-sm font-bold text-ink focus:outline-none focus:border-primary"
          aria-label="Pilih Hari"
        >
          {dayKeys.map((dk) => {
            const dn = Number(dk);
            return (
              <option key={dk} value={dn}>
                {data?.dayLabel || 'Hari'} {dn + (data?.dayOffset || 0)}
              </option>
            );
          })}
        </select>

        <div className="w-full min-w-0 flex items-center gap-1.5 px-3 py-2.5 rounded-2xl bg-surface border border-line focus-within:border-primary">
          <Search className="w-4 h-4 text-muted shrink-0" />
          <input
            type="search"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder="Cari kata…"
            className="w-full min-w-0 bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
          />
        </div>
      </div>

      {/* 3. Progress Card */}
      <div className="ocean-card p-4 space-y-2.5">
        <div className="flex items-baseline gap-2 flex-wrap">
          <strong className="text-[26px] font-extrabold text-ink tabular-nums leading-none">
            {scopedLearnedCount} / {activeWords.length}
          </strong>
          <span className="text-xs font-medium text-muted">
            {hasSessionFilter ? 'kosakata sesi ini sudah hafal' : 'kosakata sudah hafal'}
          </span>
        </div>
        <div className="h-2.5 rounded-full bg-subtle overflow-hidden">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="text-[11px] text-muted leading-snug">
          Ketuk Kanji untuk contoh kalimat Flashcard · ketuk Cara Baca untuk arti
        </p>
      </div>

      {/* 4. 2 Toggle Switch Cards */}
      <div className="grid grid-cols-2 gap-2">
        <div className="ocean-card px-3 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-bold text-ink leading-tight">Tampilkan arti</span>
          <button
            type="button"
            role="switch"
            aria-checked={showMeaning}
            aria-label="Tampilkan arti"
            onClick={() => setShowMeaning((v) => !v)}
            className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${
              showMeaning ? 'bg-primary' : 'bg-slate-400'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                showMeaning ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="ocean-card px-3 py-2.5 flex items-center justify-between gap-2">
          <span className="text-[12px] font-bold text-ink leading-tight">Sembunyikan bacaan</span>
          <button
            type="button"
            role="switch"
            aria-checked={hideReading}
            aria-label="Sembunyikan bacaan"
            onClick={() => setHideReading((v) => !v)}
            className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${
              hideReading ? 'bg-primary' : 'bg-slate-400'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                hideReading ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>

      {/* 5. Collapsible "Belum hafal" Accordion Card */}
      <div className="ocean-card overflow-hidden">
        <button
          type="button"
          onClick={() => setUnlearnedOpen((v) => !v)}
          aria-expanded={unlearnedOpen}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left"
        >
          <span className="text-sm font-bold text-ink">Belum hafal</span>
          <span className="flex items-center gap-1.5 text-xs font-bold text-accent tabular-nums">
            <span>{unlearnedWords.length} kata</span>
            {unlearnedOpen ? (
              <ChevronUp className="w-4 h-4 text-muted" />
            ) : (
              <ChevronDown className="w-4 h-4 text-muted" />
            )}
          </span>
        </button>

        {unlearnedOpen && (
          <div className="border-t border-line">
            {unlearnedWords.length === 0 ? (
              <div className="px-4 py-4 text-xs text-muted text-center">
                {hasSessionFilter
                  ? 'Semua kosakata sesi ini sudah dihafal.'
                  : `Semua kosakata ${dayTitle} sudah dihafal.`}
              </div>
            ) : (
              <div className="max-h-[300px] overflow-y-auto divide-y divide-line">
                {unlearnedWords.map((w) => (
                  <div
                    key={w.no}
                    className="px-3 py-2.5 flex items-center gap-2.5"
                  >
                    <span className="w-7 h-7 rounded-lg bg-primary-soft text-accent text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                      {w.no}
                    </span>
                    <button
                      type="button"
                      onClick={() => openExamples(w.no)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="text-sm font-bold text-ink leading-snug truncate">
                        {w.word}
                      </div>
                      <div className="text-[11px] text-muted truncate">
                        {w.reading} · {w.meaning}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => speakJapanese(w.word, ttsRate)}
                      className="w-7 h-7 rounded-full flex items-center justify-center bg-primary-soft text-accent border border-line shrink-0"
                      aria-label={`Dengar ${w.word}`}
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleLearned(selectedDay, w.no)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center border-2 border-line bg-canvas text-slate-400 shrink-0 transition"
                      aria-label={`Tandai hafal ${w.word}`}
                    >
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 6. Website-Style Vocabulary Table */}
      <div className="ocean-card overflow-hidden">
        {/* Header Row */}
        <div
          className="grid grid-cols-[40px_minmax(0,1fr)_minmax(0,1.15fr)_44px] text-white text-[11px] font-extrabold uppercase tracking-wide"
          style={{ background: 'var(--vocab-head-bg)' }}
        >
          <div className="px-1 py-2.5 text-center border-r border-white/25">NO</div>
          <div className="px-2.5 py-2.5 border-r border-white/25">KANJI</div>
          <div className="px-2.5 py-2.5 border-r border-white/25">CARA BACA</div>
          <div className="px-1 py-2.5 text-center" aria-label="Status hafal">
            ✓
          </div>
        </div>

        {/* Body Rows */}
        {filteredWords.length === 0 ? (
          <div className="px-4 py-10 text-center space-y-2.5">
            <div className="text-xs text-muted">
              Kosakata tidak ditemukan di {dayTitle}.
            </div>
            <button
              type="button"
              onClick={onOpenGlobalSearch}
              className="px-3.5 py-2 rounded-full bg-primary-soft text-accent border border-line text-xs font-bold"
            >
              Cari di Semua Level
            </button>
          </div>
        ) : (
          <div>
            {filteredWords.map((w, idx) => {
              const isLearned = learnedSet.has(w.no);
              const isDiff = difficultKeys.has(`${datasetKey}:${selectedDay}:${w.no}`);
              const rowRevealed = Boolean(revealedNos[w.no]);
              const isMeaningVisible = showMeaning || rowRevealed;
              const isReadingVisible = !hideReading || rowRevealed;
              const canToggleInline = !showMeaning || hideReading;
              const isOdd = idx % 2 === 1;

              return (
                <div
                  key={w.no}
                  className={`grid grid-cols-[40px_minmax(0,1fr)_minmax(0,1.15fr)_44px] items-stretch border-b border-line last:border-b-0 ${
                    isOdd ? '' : 'bg-surface'
                  }`}
                  style={isOdd ? { background: 'var(--vocab-row-odd)' } : undefined}
                >
                  {/* Col 1: NO */}
                  <button
                    type="button"
                    onClick={() => openExamples(w.no)}
                    className="px-1 py-2.5 flex items-center justify-center text-xs font-bold text-ink tabular-nums border-r border-line"
                    style={{ background: 'var(--vocab-no-bg)' }}
                    aria-label={`Buka contoh kalimat nomor ${w.no}`}
                  >
                    {w.no}
                  </button>

                  {/* Col 2: KANJI (tap opens Flashcard back side) */}
                  <button
                    type="button"
                    onClick={() => openExamples(w.no)}
                    className="min-w-0 px-2.5 py-2.5 flex items-center gap-1.5 text-left border-r border-line active:bg-primary-soft/50 transition-colors"
                    aria-label={`Buka contoh kalimat ${w.word}`}
                  >
                    <span className="text-[17px] font-semibold text-ink leading-snug break-words min-w-0">
                      {w.word}
                    </span>
                    {isDiff && (
                      <span
                        className="w-2 h-2 rounded-full bg-danger shrink-0"
                        aria-label="Kata sulit"
                      />
                    )}
                  </button>

                  {/* Col 3: CARA BACA (inline reveal toggle when !showMeaning || hideReading) */}
                  <div
                    className="min-w-0 px-2 py-2 flex flex-col justify-center border-r border-line"
                    onClick={canToggleInline ? undefined : () => openExamples(w.no)}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        if (canToggleInline) {
                          e.stopPropagation();
                          toggleRowReveal(w.no);
                        } else {
                          openExamples(w.no);
                        }
                      }}
                      aria-expanded={canToggleInline ? rowRevealed : undefined}
                      className={`w-full text-left text-[13px] font-semibold leading-snug break-words flex items-center justify-between gap-1 ${
                        isReadingVisible ? 'text-accent' : 'text-muted tracking-widest'
                      }`}
                    >
                      <span className="min-w-0 break-words">
                        {isReadingVisible ? w.reading || '—' : '••••'}
                      </span>
                      {canToggleInline && (
                        <span className="text-[10px] text-muted shrink-0">
                          {rowRevealed ? '▴' : '▾'}
                        </span>
                      )}
                    </button>

                    {isMeaningVisible && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openExamples(w.no);
                        }}
                        className="mt-1 w-full text-left rounded-lg px-2 py-1 text-xs leading-snug break-words"
                        style={{
                          background: 'var(--vocab-meaning-bg)',
                          color: 'var(--vocab-meaning-fg)',
                          border: '1px solid var(--vocab-meaning-border)',
                        }}
                      >
                        {w.meaning}
                      </button>
                    )}
                  </div>

                  {/* Col 4: Far-Right Green Checkmark */}
                  <div className="px-1 py-2 flex items-center justify-center">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLearned(selectedDay, w.no);
                      }}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center border-2 transition ${
                        isLearned ? 'text-white' : 'bg-canvas border-line text-slate-400'
                      }`}
                      style={
                        isLearned
                          ? {
                              background: 'var(--vocab-check-bg)',
                              borderColor: 'var(--vocab-check-border)',
                            }
                          : undefined
                      }
                      aria-label={isLearned ? 'Tandai belum hafal' : 'Tandai hafal'}
                      aria-pressed={isLearned}
                    >
                      {isLearned ? (
                        <Check className="w-4 h-4 stroke-[3] text-white" />
                      ) : (
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
