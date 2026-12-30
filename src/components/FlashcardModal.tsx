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
      <div className="h-1 bg-line w-full">
        <div
          className="h-full bg-primary transition-all duration-200"
          style={{ width: `${((index + 1) / Math.max(1, words.length)) * 100}%` }}
        />
      </div>

      {/* SRS Queue Counts & Reset Bar */}
      {isSrs && queueCounts && (
        <div className="px-[14px] pt-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold tabular-nums flex-wrap">
              <span className="px-2 py-0.5 rounded-full bg-primary-soft text-accent">
                Baru {queueCounts.newCount}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600">
                Belajar {queueCounts.learningCount}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-success-soft text-success">
                Review {queueCounts.reviewCount}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setConfirmReset((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-danger-soft text-danger border border-rose-300 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Part</span>
            </button>
          </div>

          {confirmReset && (
            <div className="ocean-card px-3 py-2.5 flex items-center justify-between gap-2 border-rose-300 bg-danger-soft">
              <span className="text-xs font-bold text-danger min-w-0 truncate">
                Reset {state.title}?
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1 rounded-lg bg-surface border border-line text-[11px] font-bold text-ink"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  className="px-2.5 py-1 rounded-lg bg-danger text-white text-[11px] font-bold"
                >
                  Ya, Reset
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Card Body */}
      <div className="flex-1 overflow-y-auto px-[14px] py-3 flex flex-col justify-between gap-3">
        <div
          className={`ocean-card p-5 flex-1 flex flex-col ${
            flipped ? 'justify-start' : 'justify-center items-center text-center'
          } min-h-[300px] cursor-pointer select-none ${showFurigana ? '' : 'nofg'}`}
          onClick={() => setFlipped((v) => !v)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setFlipped((v) => !v);
            }
          }}
        >
          {!flipped ? (
            <div className="w-full flex flex-col items-center justify-center gap-4 py-6">
              <span className="text-xs font-semibold px-3 py-1 rounded-full bg-subtle text-muted">
                No. {current.no}
              </span>
              <div className="text-5xl font-bold text-ink tracking-wide leading-tight break-words max-w-full">
                {current.word}
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleSpeak(current.word, 'front-word');
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold border transition ${
                  speakingId === 'front-word'
                    ? 'bg-primary text-white border-primary'
                    : 'bg-primary-soft text-accent border-line'
                }`}
              >
                <Volume2 className="w-4 h-4" />
                <span>Dengar Pengucapan</span>
              </button>
              <p className="text-xs text-muted mt-3 flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5" />
                Ketuk kartu untuk melihat cara baca, arti &amp; contoh kalimat
              </p>
            </div>
          ) : (
            <div className="w-full space-y-4">
              {/* Word Header */}
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-line">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-subtle text-muted">
                      No. {current.no}
                    </span>
                    {isSrs && currentSrsState && (
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                          currentSrsState.type === 'review'
                            ? 'bg-success-soft text-success'
                            : 'bg-amber-500/15 text-amber-600'
                        }`}
                      >
                        {currentSrsState.type === 'review' ? 'Review' : 'Belajar'}
                      </span>
                    )}
                    {!isSrs && learned && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-success-soft text-success">
                        Sudah Hafal
                      </span>
                    )}
                  </div>
                  <div className="text-3xl font-bold text-ink mt-1.5 leading-tight">
                    {current.word}
                  </div>
                  <div className="text-base font-semibold text-accent mt-0.5">
                    {current.reading}
                  </div>
                  <div className="text-sm text-[var(--ink-body)] font-medium mt-1">
                    {current.meaning}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {isSrs && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onMarkDifficult(state.dataset, state.day, current);
                      }}
                      className="w-9 h-9 rounded-full flex items-center justify-center border border-rose-300 bg-danger-soft text-danger"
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
                    className={`w-10 h-10 rounded-full flex items-center justify-center border transition ${
                      speakingId === 'back-word'
                        ? 'bg-primary text-white border-primary'
                        : 'bg-primary-soft text-accent border-line'
                    }`}
                    aria-label="Putar pengucapan kata"
                  >
                    <Volume2 className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Example Sentences */}
              <div className="space-y-3">
                <div className="text-xs font-bold uppercase tracking-wide text-muted">
                  Contoh Kalimat ({current.examples.length})
                </div>
                {current.examples.length === 0 ? (
                  <div className="text-xs text-muted py-4 text-center rounded-xl bg-subtle">
                    Contoh kalimat belum tersedia untuk kata ini.
                  </div>
                ) : (
                  current.examples.map(([jp, idText], ei) => (
                    <div
                      key={ei}
                      className="rounded-xl p-3.5 bg-subtle border border-line space-y-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div
                          className="text-[15px] leading-[1.95] text-ink font-medium flex-1"
                          dangerouslySetInnerHTML={{ __html: jp }}
                        />
                        <button
                          type="button"
                          onClick={() => handleSpeak(jp, `ex-${ei}`)}
                          className={`w-8 h-8 rounded-full shrink-0 flex items-center justify-center border transition ${
                            speakingId === `ex-${ei}`
                              ? 'bg-primary text-white border-primary'
                              : 'bg-surface text-accent border-line'
                          }`}
                          aria-label={`Putar contoh kalimat ${ei + 1}`}
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="text-xs text-muted leading-relaxed">
                        {idText}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setFlipped(false);
                }}
                className="w-full py-2 rounded-xl text-xs font-semibold text-muted bg-canvas border border-line flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Balik ke Sisi Depan (Kanji)
              </button>
            </div>
          )}
        </div>

        {/* Bottom Actions */}
        {isSrs && ratingLabels ? (
          <div className="space-y-2 pb-1">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={goPrev}
                className="py-2 rounded-xl text-xs font-semibold border border-line bg-surface text-ink flex items-center justify-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" />
                Sebelumnya
              </button>
              <button
                type="button"
                onClick={goNext}
                className="py-2 rounded-xl text-xs font-semibold border border-line bg-primary text-white flex items-center justify-center gap-1"
              >
                Berikutnya
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                disabled={!flipped}
                onClick={() => handleRate('ulang')}
                className="py-2.5 px-1 rounded-xl border border-danger bg-danger-soft text-danger flex flex-col items-center justify-center gap-0.5 active:scale-[0.97] transition disabled:opacity-40"
              >
                <span className="text-xs font-extrabold leading-none">Ulang</span>
                <small className="text-[10.5px] font-semibold leading-none tabular-nums">
                  {ratingLabels.ulang}
                </small>
              </button>
              <button
                type="button"
                disabled={!flipped}
                onClick={() => handleRate('sulit')}
                className="py-2.5 px-1 rounded-xl border border-amber-500/60 bg-amber-500/15 text-amber-600 flex flex-col items-center justify-center gap-0.5 active:scale-[0.97] transition disabled:opacity-40"
              >
                <span className="text-xs font-extrabold leading-none">Sulit</span>
                <small className="text-[10.5px] font-semibold leading-none tabular-nums">
                  {ratingLabels.sulit}
                </small>
              </button>
              <button
                type="button"
                disabled={!flipped}
                onClick={() => handleRate('baik')}
                className="py-2.5 px-1 rounded-xl border border-primary bg-primary-soft text-accent flex flex-col items-center justify-center gap-0.5 active:scale-[0.97] transition disabled:opacity-40"
              >
                <span className="text-xs font-extrabold leading-none">Baik</span>
                <small className="text-[10.5px] font-semibold leading-none tabular-nums">
                  {ratingLabels.baik}
                </small>
              </button>
              <button
                type="button"
                disabled={!flipped}
                onClick={() => handleRate('mudah')}
                className="py-2.5 px-1 rounded-xl border border-success bg-success-soft text-success flex flex-col items-center justify-center gap-0.5 active:scale-[0.97] transition disabled:opacity-40"
              >
                <span className="text-xs font-extrabold leading-none">Mudah</span>
                <small className="text-[10.5px] font-semibold leading-none tabular-nums">
                  {ratingLabels.mudah}
                </small>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5 pb-1">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDifficult}
                className="py-3 px-3 rounded-2xl text-sm font-semibold border border-rose-300 bg-danger-soft text-danger flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
              >
                <AlertCircle className="w-4 h-4" />
                <span>Ulangi (Sulit)</span>
              </button>
              <button
                type="button"
                onClick={handleMastered}
                className="py-3 px-3 rounded-2xl text-sm font-semibold bg-primary text-white flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
              >
                <Check className="w-4 h-4" />
                <span>{learned ? 'Sudah Hafal' : 'Tandai Hafal'}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={index === 0}
                onClick={goPrev}
                className="py-2.5 rounded-xl text-xs font-semibold border border-line bg-surface text-ink disabled:opacity-40 flex items-center justify-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" />
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={index >= words.length - 1}
                onClick={goNext}
                className="py-2.5 rounded-xl text-xs font-semibold border border-line bg-surface text-ink disabled:opacity-40 flex items-center justify-center gap-1"
              >
                Berikutnya
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
