import { useEffect, useState } from 'react';
import {
  X,
  Volume2,
  RotateCcw,
  Check,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Eye,
  EyeOff,
} from 'lucide-react';
import type { DatasetKey, FlashcardLaunchState, FlashcardProgressItem } from '../types';
import { speakJapanese } from '../services/tts';
import {
  computeNextSrsState,
  countPartQueue,
  findNextDueIndex,
  getFlashcardKey,
  getRatingIntervalLabels,
  type SrsRating,
} from '../services/flashcardSrs';

interface FlashcardModalProps {
  state: FlashcardLaunchState;
  ttsRate: 1.0 | 0.8;
  flashcardProgress?: Record<string, FlashcardProgressItem>;
  isWordLearned: (dataset: DatasetKey, day: number, no: number) => boolean;
  onToggleLearned: (dataset: DatasetKey, day: number, no: number, forceValue?: boolean) => void;
  onMarkDifficult: (dataset: DatasetKey, day: number, word: FlashcardLaunchState['words'][number]) => void;
  onRemoveDifficult?: (key: string) => void;
  onRateSrs?: (
    dataset: DatasetKey,
    day: number,
    part: 1 | 2,
    wordNo: number,
    rating: SrsRating
  ) => void;
  onResetPart?: (dataset: DatasetKey, day: number, part: 1 | 2) => void;
  onClose: () => void;
}

function getFrontKanjiSizeClass(word: string): string {
  const len = Array.from(String(word || '').trim()).length;
  if (len <= 1) return 'text-[116px] leading-[1.08]';
  if (len === 2) return 'text-[88px] leading-[1.12]';
  if (len === 3) return 'text-[70px] leading-[1.15]';
  if (len === 4) return 'text-[56px] leading-[1.18]';
  if (len === 5) return 'text-[46px] leading-[1.2]';
  if (len <= 7) return 'text-[38px] leading-[1.22]';
  if (len <= 10) return 'text-[30px] leading-[1.25]';
  return 'text-[24px] leading-[1.3]';
}

function getBackKanjiSizeClass(word: string): string {
  const len = Array.from(String(word || '').trim()).length;
  if (len <= 1) return 'text-[56px] leading-[1.08]';
  if (len <= 3) return 'text-[42px] leading-[1.12]';
  if (len <= 5) return 'text-[34px] leading-[1.18]';
  if (len <= 8) return 'text-[28px] leading-[1.22]';
  return 'text-[22px] leading-[1.28]';
}

export function FlashcardModal({
  state,
  ttsRate,
  flashcardProgress = {},
  isWordLearned,
  onToggleLearned,
  onMarkDifficult,
  onRemoveDifficult,
  onRateSrs,
  onResetPart,
  onClose,
}: FlashcardModalProps) {
  const [index, setIndex] = useState(state.initialIndex);
  const [flipped, setFlipped] = useState(state.initialFlipped);
  const [showFurigana, setShowFurigana] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setIndex(state.initialIndex);
    setFlipped(state.initialFlipped);
    setConfirmReset(false);
  }, [state]);

  const words = state.words;
  const current = words[index];
  if (!current) return null;

  const isSrs = Boolean(state.srsMode && state.part);
  const partNum = state.part || 1;
  const learned = isWordLearned(state.dataset, state.day, current.no);
  const diffKey = state.difficultKeys?.[index];

  const queueCounts = isSrs
    ? countPartQueue(words, flashcardProgress, state.day, partNum)
    : null;
  const currentSrsState = isSrs
    ? flashcardProgress[getFlashcardKey(state.day, partNum, current.no)] || null
    : null;
  const ratingLabels = isSrs ? getRatingIntervalLabels(currentSrsState) : null;

  async function handleSpeak(text: string, id: string) {
    setSpeakingId(id);
    await speakJapanese(text, ttsRate);
    setTimeout(() => setSpeakingId((cur) => (cur === id ? null : cur)), 650);
  }

  function goPrev() {
    if (isSrs) {
      setIndex((index - 1 + words.length) % words.length);
      setFlipped(false);
      return;
    }
    if (index > 0) {
      setIndex(index - 1);
      setFlipped(state.initialFlipped);
    }
  }

  function goNext() {
    if (isSrs) {
      setIndex((index + 1) % words.length);
      setFlipped(false);
      return;
    }
    if (index < words.length - 1) {
      setIndex(index + 1);
      setFlipped(state.initialFlipped);
    }
  }

  function handleDifficult() {
    onMarkDifficult(state.dataset, state.day, current);
    if (index < words.length - 1) {
      setIndex(index + 1);
      setFlipped(false);
    }
  }

  function handleMastered() {
    if (!learned) {
      onToggleLearned(state.dataset, state.day, current.no, true);
    }
    if (state.isDifficultDeck && diffKey && onRemoveDifficult) {
      onRemoveDifficult(diffKey);
    }
    if (index < words.length - 1) {
      setIndex(index + 1);
      setFlipped(false);
    }
  }

  function handleRate(rating: SrsRating) {
    if (!isSrs || !flipped || !state.part) return;
    const key = getFlashcardKey(state.day, state.part, current.no);
    const nextItem = computeNextSrsState(flashcardProgress[key] || null, rating);
    const nextProgress = { ...flashcardProgress, [key]: nextItem };
    onRateSrs?.(state.dataset, state.day, state.part, current.no, rating);
    const nextIdx = findNextDueIndex(words, nextProgress, state.day, state.part);
    setIndex(nextIdx >= 0 ? nextIdx : (index + 1) % words.length);
    setFlipped(false);
  }

  function handleConfirmReset() {
    if (!isSrs || !state.part) return;
    onResetPart?.(state.dataset, state.day, state.part);
    setConfirmReset(false);
    setIndex(0);
    setFlipped(false);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-canvas safe-top safe-bottom animate-slide-up"
      role="dialog"
      aria-modal="true"
      aria-label="Flashcard kosakata"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between px-[14px] py-3 border-b border-line bg-surface">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted truncate">
            {state.title}
          </div>
          <div className="text-sm font-bold text-ink tabular-nums">
            {index + 1} / {words.length}
            {flipped && (
              <span className="ml-2 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary-soft text-accent">
                Contoh Kalimat
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowFurigana((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium border border-line bg-subtle text-ink"
            aria-label="Toggle furigana"
          >
            {showFurigana ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>Furigana</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center border border-line bg-surface text-ink"
            aria-label="Tutup flashcard"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Progress Strip */}
      <div className="h-1.5 bg-subtle w-full overflow-hidden">
        <div
          className="h-full rounded-r-full bg-primary transition-all duration-200"
          style={{ width: `${((index + 1) / Math.max(1, words.length)) * 100}%` }}
        />
      </div>

      {/* SRS Queue Counts & Reset Bar */}
      {isSrs && queueCounts && (
        <div className="px-[14px] pt-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold tabular-nums flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full bg-primary-soft text-accent">
                Baru {queueCounts.newCount}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600">
                Belajar {queueCounts.learningCount}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-success-soft text-success">
                Review {queueCounts.reviewCount}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setConfirmReset((v) => !v)}
              className="px-3 py-1 rounded-full bg-danger-soft text-danger border border-rose-300 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Part</span>
            </button>
          </div>

          {confirmReset && (
            <div className="ocean-card px-3.5 py-2.5 flex items-center justify-between gap-2 border-rose-300 bg-danger-soft">
              <span className="text-xs font-bold text-danger min-w-0 truncate">
                Reset {state.title}?
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-1 rounded-full bg-surface border border-line text-[11px] font-bold text-ink"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  className="px-3 py-1 rounded-full bg-danger text-white text-[11px] font-bold"
                >
                  Ya, Reset
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Card Body */}
      <div className="flex-1 flex flex-col justify-between gap-3.5 px-[14px] py-3 min-h-0">
        {!flipped ? (
          <div className="flex-1 flex flex-col min-h-0">
            <div
              className={`rounded-[28px] bg-surface border border-line shadow-[var(--shadow-card)] flex-1 flex flex-col min-h-[250px] cursor-pointer select-none overflow-hidden ${
                showFurigana ? '' : 'nofg'
              }`}
              onClick={() => setFlipped(true)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setFlipped(true);
                }
              }}
            >
              <div className="flex-1 flex flex-col justify-between p-5">
                {/* Card Top Row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                    <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-subtle text-muted tabular-nums">
                      No. {current.no}
                    </span>
                    {isSrs ? (
                      <span
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                          currentSrsState?.type === 'review'
                            ? 'bg-success-soft text-success'
                            : currentSrsState
                              ? 'bg-amber-500/15 text-amber-600'
                              : 'bg-primary-soft text-accent'
                        }`}
                      >
                        {currentSrsState?.type === 'review'
                          ? 'Review'
                          : currentSrsState
                            ? 'Belajar'
                            : 'Baru'}
                      </span>
                    ) : (
                      learned && (
                        <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-success-soft text-success">
                          Sudah Hafal
                        </span>
                      )
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSpeak(current.word, 'front-word');
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 border transition active:scale-95 shrink-0 ${
                      speakingId === 'front-word'
                        ? 'bg-primary text-white border-primary'
                        : 'bg-primary-soft text-accent border-line'
                    }`}
                  >
                    <Volume2 className="w-4 h-4" />
                    <span>Suara</span>
                  </button>
                </div>

                {/* Center Hero Kanji Stage */}
                <div className="flex-1 flex flex-col items-center justify-center text-center px-2 py-4">
                  <div
                    className={`${getFrontKanjiSizeClass(
                      current.word
                    )} font-bold text-ink tracking-tight break-words max-w-full`}
                  >
                    {current.word}
                  </div>
                </div>

                {/* Card Bottom Flip Prompt */}
                <div className="pt-3 border-t border-line flex items-center justify-center gap-1.5 text-[11.5px] font-medium text-muted">
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>Ketuk kartu untuk lihat arti &amp; contoh</span>
                </div>
              </div>
            </div>

            {/* Subtle Stacked Next-Card Edge */}
            {words.length > 1 && (
              <div
                className="mx-5 h-2.5 rounded-b-[20px] bg-subtle border-x border-b border-line shrink-0"
                aria-hidden="true"
              />
            )}
          </div>
        ) : (
          <div
            className={`flex-1 overflow-y-auto space-y-3 min-h-0 ${
              showFurigana ? '' : 'nofg'
            }`}
          >
            {/* Opsi C — Card 1: Answer Card */}
            <div
              className="rounded-[24px] bg-surface border border-line shadow-[var(--shadow-card)] p-4 pb-5 space-y-3.5 cursor-pointer select-none"
              onClick={() => setFlipped(false)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setFlipped(false);
                }
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-subtle text-muted tabular-nums">
                    No. {current.no}
                  </span>
                  {isSrs ? (
                    <span
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                        currentSrsState?.type === 'review'
                          ? 'bg-success-soft text-success'
                          : currentSrsState
                            ? 'bg-amber-500/15 text-amber-600'
                            : 'bg-primary-soft text-accent'
                      }`}
                    >
                      {currentSrsState?.type === 'review'
                        ? 'Review'
                        : currentSrsState
                          ? 'Belajar'
                          : 'Baru'}
                    </span>
                  ) : (
                    learned && (
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-success-soft text-success">
                        Sudah Hafal
                      </span>
                    )
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {isSrs && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onMarkDifficult(state.dataset, state.day, current);
                      }}
                      className="w-8 h-8 rounded-full flex items-center justify-center border border-rose-300 bg-danger-soft text-danger active:scale-95 transition"
                      aria-label="Tandai kata sulit"
                      title="Masukkan ke Kata Sulit"
                    >
                      <AlertCircle className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSpeak(current.word, 'back-word');
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 border transition active:scale-95 shrink-0 ${
                      speakingId === 'back-word'
                        ? 'bg-primary text-white border-primary'
                        : 'bg-primary-soft text-accent border-line'
                    }`}
                    aria-label="Putar pengucapan kata"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Suara</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col items-center text-center gap-1 px-1">
                <div
                  className={`${getBackKanjiSizeClass(
                    current.word
                  )} font-bold text-ink tracking-tight break-words max-w-full`}
                >
                  {current.word}
                </div>
                <div className="text-[19px] font-bold text-accent leading-snug break-words max-w-full">
                  {current.reading}
                </div>
                <div className="text-[18px] font-extrabold text-ink leading-snug break-words max-w-full mt-0.5">
                  {current.meaning}
                </div>
              </div>
            </div>

            {/* Opsi C — Card 2: Example Sentences Card */}
            <div className="rounded-[24px] bg-surface border border-line shadow-[var(--shadow-card)] overflow-hidden">
              <div className="px-4 py-3 border-b border-line flex items-center justify-between gap-2">
                <span className="text-[13px] font-extrabold text-ink">
                  Contoh Kalimat
                </span>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-subtle text-muted tabular-nums">
                  {current.examples.length} kalimat
                </span>
              </div>

              {current.examples.length === 0 ? (
                <div className="px-4 py-6 text-xs text-muted text-center">
                  Contoh kalimat belum tersedia untuk kata ini.
                </div>
              ) : (
                <div className="divide-y divide-line">
                  {current.examples.map(([jp, idText], ei) => (
                    <div key={ei} className="px-4 py-3.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-2.5">
                        <div
                          className="text-[16px] leading-[2.0] text-ink font-semibold flex-1 break-words min-w-0"
                          dangerouslySetInnerHTML={{ __html: jp }}
                        />
                        <button
                          type="button"
                          onClick={() => handleSpeak(jp, `ex-${ei}`)}
                          className={`w-8 h-8 rounded-full shrink-0 mt-1 flex items-center justify-center border transition active:scale-95 ${
                            speakingId === `ex-${ei}`
                              ? 'bg-primary text-white border-primary'
                              : 'bg-subtle text-accent border-line'
                          }`}
                          aria-label={`Putar contoh kalimat ${ei + 1}`}
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="text-[13px] text-muted leading-relaxed">
                        {idText}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Bottom Actions */}
        {isSrs && ratingLabels ? (
          <div className="space-y-2 pb-1 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={goPrev}
                aria-label="Sebelumnya"
                className="w-10 h-10 rounded-full bg-surface border border-line text-ink flex items-center justify-center shrink-0 active:scale-95 transition"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              {!flipped ? (
                <button
                  type="button"
                  onClick={() => setFlipped(true)}
                  className="flex-1 h-10 rounded-full bg-navy text-navy-text text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.99] transition"
                >
                  <span>Lihat Jawaban</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setFlipped(false)}
                  className="flex-1 h-10 rounded-full bg-surface border border-line text-ink text-xs font-bold flex items-center justify-center gap-1.5 active:bg-subtle transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Balik ke Kanji</span>
                </button>
              )}
              <button
                type="button"
                onClick={goNext}
                aria-label="Berikutnya"
                className="w-10 h-10 rounded-full bg-surface border border-line text-ink flex items-center justify-center shrink-0 active:scale-95 transition"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => handleRate('ulang')}
                className="py-2.5 px-1 rounded-2xl border border-danger bg-danger-soft text-danger flex flex-col items-center justify-center gap-0.5 active:scale-[0.97] transition"
              >
                <span className="text-xs font-extrabold leading-none">Ulang</span>
                <small className="text-[10.5px] font-semibold leading-none tabular-nums">
                  {ratingLabels.ulang}
                </small>
              </button>
              <button
                type="button"
                onClick={() => handleRate('sulit')}
                className="py-2.5 px-1 rounded-2xl border border-amber-500/60 bg-amber-500/15 text-amber-600 flex flex-col items-center justify-center gap-0.5 active:scale-[0.97] transition"
              >
                <span className="text-xs font-extrabold leading-none">Sulit</span>
                <small className="text-[10.5px] font-semibold leading-none tabular-nums">
                  {ratingLabels.sulit}
                </small>
              </button>
              <button
                type="button"
                onClick={() => handleRate('baik')}
                className="py-2.5 px-1 rounded-2xl border border-primary bg-primary-soft text-accent flex flex-col items-center justify-center gap-0.5 active:scale-[0.97] transition"
              >
                <span className="text-xs font-extrabold leading-none">Baik</span>
                <small className="text-[10.5px] font-semibold leading-none tabular-nums">
                  {ratingLabels.baik}
                </small>
              </button>
              <button
                type="button"
                onClick={() => handleRate('mudah')}
                className="py-2.5 px-1 rounded-2xl border border-success bg-success-soft text-success flex flex-col items-center justify-center gap-0.5 active:scale-[0.97] transition"
              >
                <span className="text-xs font-extrabold leading-none">Mudah</span>
                <small className="text-[10.5px] font-semibold leading-none tabular-nums">
                  {ratingLabels.mudah}
                </small>
              </button>
            </div>
          </div>
        ) : !flipped ? (
          <div className="flex items-center gap-2.5 pb-1 shrink-0">
            <button
              type="button"
              disabled={index === 0}
              onClick={goPrev}
              aria-label="Sebelumnya"
              className="w-12 h-12 rounded-full bg-surface border border-line text-ink flex items-center justify-center shrink-0 active:scale-95 transition disabled:opacity-40"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setFlipped(true)}
              className="flex-1 h-12 rounded-full bg-navy text-navy-text text-sm font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.99] transition"
            >
              <span>Lihat Jawaban</span>
            </button>
            <button
              type="button"
              disabled={index >= words.length - 1}
              onClick={goNext}
              aria-label="Berikutnya"
              className="w-12 h-12 rounded-full bg-surface border border-line text-ink flex items-center justify-center shrink-0 active:scale-95 transition disabled:opacity-40"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        ) : (
          <div className="space-y-2 pb-1 shrink-0">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDifficult}
                className="py-3 px-3 rounded-full text-sm font-semibold border border-rose-300 bg-danger-soft text-danger flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
              >
                <AlertCircle className="w-4 h-4" />
                <span>Ulangi (Sulit)</span>
              </button>
              <button
                type="button"
                onClick={handleMastered}
                className="py-3 px-3 rounded-full text-sm font-semibold bg-primary text-white flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
              >
                <Check className="w-4 h-4" />
                <span>{learned ? 'Sudah Hafal' : 'Tandai Hafal'}</span>
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={index === 0}
                onClick={goPrev}
                aria-label="Sebelumnya"
                className="w-10 h-10 rounded-full bg-surface border border-line text-ink flex items-center justify-center shrink-0 active:scale-95 transition disabled:opacity-40"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setFlipped(false)}
                className="flex-1 h-10 rounded-full bg-surface border border-line text-ink text-xs font-bold flex items-center justify-center gap-1.5 active:bg-subtle transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Balik ke Kanji</span>
              </button>
              <button
                type="button"
                disabled={index >= words.length - 1}
                onClick={goNext}
                aria-label="Berikutnya"
                className="w-10 h-10 rounded-full bg-surface border border-line text-ink flex items-center justify-center shrink-0 active:scale-95 transition disabled:opacity-40"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
