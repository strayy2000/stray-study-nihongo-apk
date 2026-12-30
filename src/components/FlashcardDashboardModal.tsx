import { useMemo } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import type { DatasetKey, FlashcardProgressItem, KotobaDataset } from '../types';
import {
  countMasteredInDataset,
  countPartQueue,
  getPartWords,
} from '../services/flashcardSrs';
import { getDatasetLabel } from '../utils/format';

interface FlashcardDashboardModalProps {
  datasetKey: DatasetKey;
  data: KotobaDataset | null;
  progress: Record<string, FlashcardProgressItem>;
  selectedDay: number | null;
  onSelectDay: (day: number | null) => void;
  onStartPart: (day: number, part: 1 | 2) => void;
  onClose: () => void;
}

export function FlashcardDashboardModal({
  datasetKey,
  data,
  progress,
  selectedDay,
  onSelectDay,
  onStartPart,
  onClose,
}: FlashcardDashboardModalProps) {
  const dayLabel = data?.dayLabel || 'Hari';
  const dayOffset = data?.dayOffset || 0;

  const dayKeys = useMemo(
    () => (data ? Object.keys(data.days).sort((a, b) => Number(a) - Number(b)) : []),
    [data]
  );

  const stats = useMemo(
    () => countMasteredInDataset(data, progress, selectedDay ?? undefined),
    [data, progress, selectedDay]
  );

  const selectedDayTitle =
    selectedDay !== null ? `${dayLabel.toUpperCase()} ${selectedDay + dayOffset}` : '';

  const selectedDayParts = useMemo(() => {
    if (!data || selectedDay === null) return [];
    const allWords = data.days[String(selectedDay)] || [];
    return ([1, 2] as const).map((part) => {
      const words = getPartWords(allWords, part);
      const counts = countPartQueue(words, progress, selectedDay, part);
      const pct =
        words.length > 0 ? Math.round((counts.reviewCount / words.length) * 100) : 0;
      return { part, words, counts, pct };
    });
  }, [data, selectedDay, progress]);

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-canvas safe-top safe-bottom animate-slide-up"
      role="dialog"
      aria-modal="true"
      aria-label="Dashboard Flashcard"
    >
      {/* Top Header */}
      <div className="px-[14px] pt-3 pb-3 flex items-center justify-between gap-3 border-b border-line bg-canvas/95 backdrop-blur-sm">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold text-ink leading-tight truncate">
            Flashcard {getDatasetLabel(datasetKey)}
          </h1>
          <p className="text-xs text-muted leading-snug mt-0.5">
            Belajar kosakata per {dayLabel} dan Part.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-3.5 py-2 rounded-xl bg-navy text-navy-text text-xs font-bold flex items-center gap-1.5 shrink-0 active:scale-[0.98] transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Kembali</span>
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-[14px] py-4 space-y-4">
        {/* 3 Overview Stat Cards */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="ocean-card p-3">
            <div className="text-xl font-extrabold text-ink tabular-nums leading-tight">
              {stats.total.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] font-medium text-muted leading-snug mt-1">
              Kosakata tersedia
            </div>
          </div>
          <div className="ocean-card p-3">
            <div className="text-xl font-extrabold text-ink tabular-nums leading-tight">
              {stats.mastered.toLocaleString('id-ID')}
            </div>
            <div className="text-[11px] font-medium text-muted leading-snug mt-1">
              Sudah dikuasai
            </div>
          </div>
          <div className="ocean-card p-3">
            <div className="text-xl font-extrabold text-accent tabular-nums leading-tight">
              {stats.pct}%
            </div>
            <div className="text-[11px] font-medium text-muted leading-snug mt-1">
              Progres belajar
            </div>
          </div>
        </div>

        {/* Day Picker vs Part Picker */}
        {selectedDay === null ? (
          <div className="space-y-3">
            <h2 className="text-base font-extrabold text-ink">Pilih {dayLabel}</h2>
            {!data ? (
              <div className="ocean-card py-10 text-center text-xs text-muted">
                Memuat kosakata…
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {dayKeys.map((dk) => {
                  const dn = Number(dk);
                  const words = data.days[dk] || [];
                  const dayStats = countMasteredInDataset(data, progress, dn);
                  return (
                    <button
                      key={dk}
                      type="button"
                      onClick={() => onSelectDay(dn)}
                      className="ocean-card p-3.5 text-left space-y-1.5 active:scale-[0.98] transition"
                    >
                      <div className="text-[15px] font-extrabold text-ink leading-tight">
                        {dayLabel.toUpperCase()} {dn + dayOffset}
                      </div>
                      <div className="text-xs text-muted leading-snug">
                        {words.length} kosakata · 2 Part
                      </div>
                      {dayStats.mastered > 0 && (
                        <div className="space-y-1 pt-0.5">
                          <div className="h-1.5 rounded-full bg-subtle overflow-hidden">
                            <div
                              className="h-full rounded-full bg-primary transition-all"
                              style={{ width: `${dayStats.pct}%` }}
                            />
                          </div>
                          <div className="text-[10.5px] font-semibold text-accent tabular-nums">
                            {dayStats.mastered} dikuasai
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base font-extrabold text-ink leading-snug">
                  {selectedDayTitle} · Pilih Part
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Pilih bagian kosakata yang ingin kamu pelajari.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectDay(null)}
                className="px-3 py-1.5 rounded-xl bg-surface border border-line text-xs font-bold text-ink flex items-center gap-1 shrink-0 active:scale-[0.98] transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Ganti {dayLabel}</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {selectedDayParts.map(({ part, words, counts, pct }) => (
                <button
                  key={part}
                  type="button"
                  disabled={!words.length}
                  onClick={() => onStartPart(selectedDay, part)}
                  className="ocean-card w-full p-4 text-left space-y-2.5 active:scale-[0.99] transition disabled:opacity-50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-base font-extrabold text-ink">
                        PART {part}
                      </div>
                      <div className="text-xs text-muted mt-0.5 tabular-nums">
                        {words.length} kosakata · {counts.reviewCount} masuk review
                        {counts.learningCount > 0
                          ? ` · ${counts.learningCount} belajar`
                          : ''}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted shrink-0" />
                  </div>
                  <div className="h-2 rounded-full bg-subtle overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>

            <div className="text-center text-xs text-muted pt-1">
              {selectedDayTitle} tersedia dalam 2 Part.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
