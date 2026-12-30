import { useMemo, useState } from 'react';
import { Volume2, Check, Search, Layers, AlertCircle } from 'lucide-react';
import type { DatasetKey, KotobaDataset, KotobaWord } from '../types';
import { speakJapanese } from '../services/tts';

interface KotobaViewProps {
  datasetKey: DatasetKey;
  data: KotobaDataset | null;
  selectedDay: number;
  learnedMap: Record<string, number[]>;
  difficultKeys: Set<string>;
  ttsRate: 1.0 | 0.8;
  onChangeDay: (d: number) => void;
  onToggleLearned: (day: number, no: number) => void;
  /** Clicking a vocabulary row MUST open flashcard directly on BACK SIDE (contoh kalimat)! */
  onOpenWordExamples: (words: KotobaWord[], index: number, day: number) => void;
  onOpenDayFlashcard: (words: KotobaWord[], day: number) => void;
  onOpenGlobalSearch: () => void;
}

export function KotobaView({
  datasetKey,
  data,
  selectedDay,
  learnedMap,
  difficultKeys,
  ttsRate,
  onChangeDay,
  onToggleLearned,
  onOpenWordExamples,
  onOpenDayFlashcard,
  onOpenGlobalSearch,
}: KotobaViewProps) {
  const [localQuery, setLocalQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'unlearned' | 'learned' | 'difficult'>('all');
  const [showMeaning, setShowMeaning] = useState(true);
  const [hideReading, setHideReading] = useState(false);

  const dayKeys = useMemo(
    () => (data ? Object.keys(data.days).sort((a, b) => Number(a) - Number(b)) : []),
    [data]
  );

  const dayWords = useMemo(
    () => (data?.days[String(selectedDay)] || []),
    [data, selectedDay]
  );

  const learnedSet = useMemo(
    () => new Set(learnedMap[String(selectedDay)] || []),
    [learnedMap, selectedDay]
  );

  const filteredWords = useMemo(() => {
    const q = localQuery.trim().toLowerCase();
    return dayWords.filter((w) => {
      const isLearned = learnedSet.has(w.no);
      const isDiff = difficultKeys.has(`${datasetKey}:${selectedDay}:${w.no}`);
      if (filter === 'unlearned' && isLearned) return false;
      if (filter === 'learned' && !isLearned) return false;
      if (filter === 'difficult' && !isDiff) return false;
      if (!q) return true;
      return (
        String(w.no).includes(q) ||
        w.word.toLowerCase().includes(q) ||
        w.reading.toLowerCase().includes(q) ||
        w.meaning.toLowerCase().includes(q)
      );
    });
  }, [dayWords, localQuery, filter, learnedSet, difficultKeys, datasetKey, selectedDay]);

  const pct = dayWords.length > 0 ? Math.round((learnedSet.size / dayWords.length) * 100) : 0;
  const dayTitle = `${data?.dayLabel || 'Hari'} ${selectedDay + (data?.dayOffset || 0)}`;

  return (
    <div className="px-[14px] pt-2 pb-6 space-y-3">
      {/* Day Selector + Flashcard Launch */}
      <div className="flex items-center gap-2">
        <select
          value={selectedDay}
          onChange={(e) => onChangeDay(Number(e.target.value))}
          className="flex-1 px-3 py-2.5 rounded-2xl bg-surface border border-line text-sm font-bold text-ink focus:outline-none focus:border-primary"
          aria-label="Pilih Hari"
        >
          {dayKeys.map((dk) => {
            const dn = Number(dk);
            return (
              <option key={dk} value={dn}>
                {data?.dayLabel || 'Hari'} {dn + (data?.dayOffset || 0)} ({data?.days[dk]?.length || 0} kata)
              </option>
            );
          })}
        </select>
        <button
          type="button"
          onClick={() => onOpenDayFlashcard(dayWords, selectedDay)}
          className="px-3.5 py-2.5 rounded-2xl bg-primary text-white text-xs font-bold flex items-center gap-1.5 shrink-0 active:scale-[0.98] transition"
        >
          <Layers className="w-4 h-4" />
          <span>Flashcard</span>
        </button>
      </div>

      {/* Progress Card */}
      <div className="ocean-card px-4 py-3 space-y-2">
        <div className="flex items-center justify-between text-xs font-bold">
          <span className="text-ink">{dayTitle}</span>
          <span className="text-accent tabular-nums">
            {learnedSet.size} / {dayWords.length} hafal ({pct}%)
          </span>
        </div>
        <div className="h-2 rounded-full bg-subtle overflow-hidden">
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="text-[11px] text-muted">
          Tip: ketuk baris kosakata untuk langsung membuka <b>contoh kalimat</b> di Flashcard!
        </p>
      </div>

      {/* Search Bar */}
      <div className="flex items-center gap-2">
        <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-2xl bg-surface border border-line">
          <Search className="w-4 h-4 text-muted shrink-0" />
          <input
            type="search"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder={`Cari di ${dayTitle}…`}
            className="flex-1 bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none min-w-0"
          />
        </div>
        <button
          type="button"
          onClick={onOpenGlobalSearch}
          className="px-3 py-2 rounded-2xl bg-subtle border border-line text-[11px] font-bold text-ink shrink-0"
        >
          Semua Level
        </button>
      </div>

      {/* Filter Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {(
          [
            ['all', 'Semua'],
            ['unlearned', 'Belum'],
            ['learned', 'Hafal'],
            ['difficult', 'Sulit'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setFilter(k)}
            className={`px-3 py-1 rounded-full text-xs font-bold border shrink-0 transition ${
              filter === k
                ? 'bg-navy text-navy-text border-navy'
                : 'bg-surface text-muted border-line'
            }`}
          >
            {label}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowMeaning((v) => !v)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              showMeaning ? 'bg-primary-soft text-accent border-primary' : 'bg-surface text-muted border-line'
            }`}
          >
            Arti
          </button>
          <button
            type="button"
            onClick={() => setHideReading((v) => !v)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              !hideReading ? 'bg-primary-soft text-accent border-primary' : 'bg-surface text-muted border-line'
            }`}
          >
            Bacaan
          </button>
        </div>
      </div>

      {/* Word List */}
      <div className="space-y-2">
        {filteredWords.length === 0 ? (
          <div className="ocean-card py-10 text-center text-xs text-muted">
            Tidak ada kosakata yang cocok.
          </div>
        ) : (
          filteredWords.map((w) => {
            const isLearned = learnedSet.has(w.no);
            const isDiff = difficultKeys.has(`${datasetKey}:${selectedDay}:${w.no}`);
            const originalIndex = dayWords.findIndex((x) => x.no === w.no);
            return (
              <div
                key={w.no}
                onClick={() => onOpenWordExamples(dayWords, Math.max(0, originalIndex), selectedDay)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenWordExamples(dayWords, Math.max(0, originalIndex), selectedDay);
                  }
                }}
                className="ocean-card px-3 py-2.5 flex items-center gap-2.5 cursor-pointer active:scale-[0.99] transition"
              >
                <span className="w-7 text-center text-xs font-bold text-muted tabular-nums shrink-0">
                  {w.no}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-lg font-bold text-ink leading-snug">{w.word}</span>
                    {!hideReading && (
                      <span className="text-xs font-semibold text-accent">{w.reading}</span>
                    )}
                    {isDiff && (
                      <AlertCircle className="w-3.5 h-3.5 text-danger shrink-0 self-center" />
                    )}
                  </div>
                  {showMeaning && (
                    <div className="text-xs text-muted mt-0.5 leading-snug">{w.meaning}</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    speakJapanese(w.word, ttsRate);
                  }}
                  className="w-8 h-8 rounded-full flex items-center justify-center bg-primary-soft text-accent border border-line shrink-0"
                  aria-label={`Dengar ${w.word}`}
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleLearned(selectedDay, w.no);
                  }}
                  className={`w-8 h-8 rounded-full flex items-center justify-center border shrink-0 transition ${
                    isLearned
                      ? 'bg-success text-white border-success'
                      : 'bg-canvas text-muted border-line'
                  }`}
                  aria-label={isLearned ? 'Tandai belum hafal' : 'Tandai hafal'}
                >
                  <Check className="w-4 h-4 stroke-[2.5]" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
