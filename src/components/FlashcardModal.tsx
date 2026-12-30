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
import type { FlashcardLaunchState } from '../types';
import { speakJapanese } from '../services/tts';

interface FlashcardModalProps {
  state: FlashcardLaunchState;
  ttsRate: 1.0 | 0.8;
  isWordLearned: (dataset: FlashcardLaunchState['dataset'], day: number, no: number) => boolean;
  onToggleLearned: (dataset: FlashcardLaunchState['dataset'], day: number, no: number, forceValue?: boolean) => void;
  onMarkDifficult: (dataset: FlashcardLaunchState['dataset'], day: number, word: FlashcardLaunchState['words'][number]) => void;
  onRemoveDifficult?: (key: string) => void;
  onClose: () => void;
}

export function FlashcardModal({
  state,
  ttsRate,
  isWordLearned,
  onToggleLearned,
  onMarkDifficult,
  onRemoveDifficult,
  onClose,
}: FlashcardModalProps) {
  const [index, setIndex] = useState(state.initialIndex);
  const [flipped, setFlipped] = useState(state.initialFlipped);
  const [showFurigana, setShowFurigana] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  useEffect(() => {
    setIndex(state.initialIndex);
    setFlipped(state.initialFlipped);
  }, [state]);

  const words = state.words;
  const current = words[index];
  if (!current) return null;

  const learned = isWordLearned(state.dataset, state.day, current.no);
  const diffKey = state.difficultKeys?.[index];

  async function handleSpeak(text: string, id: string) {
    setSpeakingId(id);
    await speakJapanese(text, ttsRate);
    setTimeout(() => setSpeakingId((cur) => (cur === id ? null : cur)), 650);
  }

  function goPrev() {
    if (index > 0) {
      setIndex(index - 1);
      setFlipped(state.initialFlipped);
    }
  }

  function goNext() {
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

      {/* Card Body */}
      <div className="flex-1 overflow-y-auto px-[14px] py-4 flex flex-col justify-between gap-4">
        <div
          className={`ocean-card p-5 flex-1 flex flex-col ${flipped ? 'justify-start' : 'justify-center items-center text-center'} min-h-[340px] cursor-pointer select-none ${showFurigana ? '' : 'nofg'}`}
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
            <div className="w-full flex flex-col items-center justify-center gap-4 py-8">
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
              <p className="text-xs text-muted mt-4 flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5" />
                Ketuk kartu untuk melihat bacaan, arti &amp; contoh kalimat
              </p>
            </div>
          ) : (
            <div className="w-full space-y-4">
              {/* Word Header */}
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-line">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-subtle text-muted">
                      No. {current.no}
                    </span>
                    {learned && (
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
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSpeak(current.word, 'back-word');
                  }}
                  className={`w-10 h-10 rounded-full shrink-0 flex items-center justify-center border transition ${
                    speakingId === 'back-word'
                      ? 'bg-primary text-white border-primary'
                      : 'bg-primary-soft text-accent border-line'
                  }`}
                  aria-label="Putar pengucapan kata"
                >
                  <Volume2 className="w-5 h-5" />
                </button>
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
        <div className="space-y-2.5 pb-1">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDifficult}
              className="py-3 px-3 rounded-2xl text-sm font-semibold border border-danger/30 bg-danger-soft text-danger flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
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
      </div>
    </div>
  );
}
