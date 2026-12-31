import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Search,
  Volume2,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Flag,
  LayoutGrid,
  X,
  RotateCcw,
} from 'lucide-react';
import type { BunpouDataset, BunpouQuizItem, JlptLevel, QuizHistoryItem } from '../types';
import { renderBunpouMarkup, stripHtml } from '../utils/format';
import { speakJapanese } from '../services/tts';

interface BunpouTargetScopeProp {
  chapterNum: number;
  grammarIds: number[];
  label: string;
  taskKey?: string;
}

interface BunpouViewProps {
  level: JlptLevel;
  data: BunpouDataset | null;
  selectedChapter: number | null;
  selectedGrammarId: number | null;
  ttsRate: 1.0 | 0.8;
  targetScope?: BunpouTargetScopeProp | null;
  scheduleDone?: Record<string, boolean>;
  onChangeLevel: (lv: JlptLevel) => void;
  onSelectChapter: (ch: number | null) => void;
  onSelectGrammar: (gid: number | null) => void;
  onToggleTargetGrammarDone?: (grammarId: number) => void;
  onCompleteTargetGrammarAndReturn?: (grammarId: number) => void;
  onBackToTarget?: () => void;
  onSaveQuizHistory: (item: QuizHistoryItem) => void;
}

interface StarOrderInfo {
  matched: string;
  idx: number[];
  star: number;
}

function stripForChoiceMatch(s: string): string {
  return String(s || '')
    .replace(/\{[^}]+\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[①②③④★\s]/g, '');
}

function parseStarOrder(q: BunpouQuizItem): StarOrderInfo | null {
  if (q.mondai !== 2) return null;
  const m = String(q.explanation || '').match(/Urutan jawaban:<\/b><br>([^<]*)/);
  if (!m) return null;
  const raw = m[1].split('→').map((x) => x.trim());
  const idx = raw.map(
    (x) => q.choices.findIndex((c) => stripForChoiceMatch(c) === stripForChoiceMatch(x)) + 1
  );
  if (idx.some((i) => i < 1) || idx.length === 0) return null;
  return {
    matched: m[0],
    idx,
    star: raw.findIndex((x) => x.includes('★')),
  };
}

function getBunpouMondaiMeta(mondai: number): { title: string; instruction: string } {
  if (mondai === 1) {
    return {
      title: '問題1　つぎの文の（　）に入れるのに最もよいものを選びなさい。',
      instruction: 'Pilih jawaban yang paling tepat untuk mengisi kurung（　）.',
    };
  }
  if (mondai === 2) {
    return {
      title: '問題2　つぎの文の ★ に入る最もよいものを選びなさい。',
      instruction:
        'Susun empat pilihan menjadi kalimat yang benar, lalu pilih yang masuk ke kotak ★.',
    };
  }
  return {
    title: '問題3　つぎの文章を読んで、文章全体の内容を考えて、16 から 20 の中に入る最もよいものを選びなさい。',
    instruction: 'Baca teks, lalu pilih yang paling tepat untuk setiap kotak 16–20.',
  };
}

function formatGrammarLabel(rawTitle: string): string {
  const plain = stripHtml(String(rawTitle || '').replace(/([一-龠々]+)\{[^}]+\}/g, '$1'));
  return plain.length > 24 ? `${plain.slice(0, 24)}…` : plain;
}

interface QuizActiveState {
  level: JlptLevel;
  chapterNum: number;
  kind: 'short' | 'sim';
  answers: Record<number, number>;
  flags: Record<number, boolean>;
  submitted: boolean;
  armFinish: boolean;
  historySaved: boolean;
  resultFilter: 'all' | 'wrong';
  openExplanations: Record<number, boolean>;
  startedAt: number;
  returnToIdx: number | null;
}

export function BunpouView({
  level,
  data,
  selectedChapter,
  selectedGrammarId,
  ttsRate,
  targetScope,
  scheduleDone,
  onChangeLevel,
  onSelectChapter,
  onSelectGrammar,
  onToggleTargetGrammarDone,
  onCompleteTargetGrammarAndReturn,
  onBackToTarget,
  onSaveQuizHistory,
}: BunpouViewProps) {
  const [query, setQuery] = useState('');
  const [showFg, setShowFg] = useState(true);
  const [showAr, setShowAr] = useState(true);
  const [navOpen, setNavOpen] = useState(false);
  const [passageTransOpen, setPassageTransOpen] = useState(false);
  const [quizActive, setQuizActive] = useState<QuizActiveState | null>(null);
  const pendingScrollIdxRef = useRef<number | null>(null);

  // Clear quiz only when leaving the chapter or switching JLPT level
  useEffect(() => {
    setQuizActive((prev) => {
      if (!prev) return null;
      if (selectedChapter === null || prev.chapterNum !== selectedChapter || prev.level !== level) {
        return null;
      }
      return prev;
    });
  }, [level, selectedChapter]);

  // Restore scroll position when returning from grammar detail back to quiz
  useEffect(() => {
    if (selectedGrammarId === null && quizActive && pendingScrollIdxRef.current !== null) {
      const targetIdx = pendingScrollIdxRef.current;
      pendingScrollIdxRef.current = null;
      setTimeout(() => {
        const el = document.getElementById(`bunpou-q-${targetIdx}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
    }
  }, [selectedGrammarId, quizActive]);

  const chapters = data?.chapters || [];
  const activeGrammar =
    selectedGrammarId && data?.grammars[String(selectedGrammarId)]
      ? data.grammars[String(selectedGrammarId)]
      : null;

  const activeChapter = useMemo(
    () => (selectedChapter !== null ? chapters.find((c) => c.num === selectedChapter) || null : null),
    [chapters, selectedChapter]
  );

  const filteredChapters = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !data) return chapters;
    return chapters.filter((ch) => {
      if (ch.title.toLowerCase().includes(q) || ch.desc.toLowerCase().includes(q)) return true;
      return ch.grammarIds.some((gid) => {
        const g = data.grammars[String(gid)];
        if (!g) return false;
        return g.t.toLowerCase().includes(q) || g.a.toLowerCase().includes(q);
      });
    });
  }, [chapters, query, data]);

  function startQuiz(kind: 'short' | 'sim') {
    if (!activeChapter) return;
    setNavOpen(false);
    setPassageTransOpen(false);
    setQuizActive({
      level,
      chapterNum: activeChapter.num,
      kind,
      answers: {},
      flags: {},
      submitted: false,
      armFinish: false,
      historySaved: false,
      resultFilter: 'all',
      openExplanations: {},
      startedAt: Date.now(),
      returnToIdx: null,
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function recordHistory(state: QuizActiveState, questions: BunpouQuizItem[]) {
    if (!activeChapter || state.historySaved) return;
    const correctCount = questions.reduce(
      (acc, q, idx) => acc + (state.answers[idx] === q.answer ? 1 : 0),
      0
    );
    const score = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
    const wrongItems = questions
      .map((q, idx) =>
        state.answers[idx] !== q.answer
          ? {
              prompt: stripHtml(renderBunpouMarkup(q.prompt)),
              selected:
                state.answers[idx] !== undefined
                  ? stripHtml(renderBunpouMarkup(q.choices[state.answers[idx]] || ''))
                  : '(kosong)',
              correct: stripHtml(renderBunpouMarkup(q.choices[q.answer] || '')),
              explanation: stripHtml(renderBunpouMarkup(q.explanation)),
              translation: q.translation,
            }
          : null
      )
      .filter((x): x is NonNullable<typeof x> => x !== null);
    onSaveQuizHistory({
      id: `bp-${Date.now()}`,
      date: new Date().toISOString(),
      mode: 'bunpou',
      level,
      title: `Bunpou ${level.toUpperCase()} · ${activeChapter.label} (${state.kind === 'sim' ? 'Simulasi' : 'Kuis Singkat'})`,
      score,
      correct: correctCount,
      total: questions.length,
      durationSec: Math.max(1, Math.round((Date.now() - state.startedAt) / 1000)),
      wrongItems,
    });
  }

  function openGrammarFromQuiz(gid: number, qIdx: number) {
    setQuizActive((prev) => (prev ? { ...prev, returnToIdx: qIdx } : null));
    onSelectGrammar(gid);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function returnFromGrammarToQuiz() {
    if (quizActive && quizActive.returnToIdx !== null) {
      pendingScrollIdxRef.current = quizActive.returnToIdx;
    }
    onSelectGrammar(null);
  }

  // Grammar detail view (preserves quizActive if opened from Kuis/Simulasi)
  if (activeGrammar) {
    const fromQuizLabel =
      quizActive && quizActive.chapterNum === selectedChapter
        ? `${quizActive.kind === 'sim' ? 'Simulasi' : 'Kuis Singkat'} Bab ${quizActive.chapterNum}${
            quizActive.returnToIdx !== null ? ` (Soal ${quizActive.returnToIdx + 1})` : ''
          }`
        : null;

    const resolvedChapter =
      activeChapter ||
      chapters.find((c) => c.grammarIds.includes(activeGrammar.id)) ||
      null;
    const isScopedTarget = Boolean(
      !fromQuizLabel && targetScope && targetScope.grammarIds.includes(activeGrammar.id)
    );
    const navIds =
      isScopedTarget && targetScope
        ? targetScope.grammarIds
        : resolvedChapter?.grammarIds || [activeGrammar.id];
    const currentNavIdx = navIds.indexOf(activeGrammar.id);
    const prevGrammarId = currentNavIdx > 0 ? navIds[currentNavIdx - 1] : null;
    const nextGrammarId =
      currentNavIdx >= 0 && currentNavIdx < navIds.length - 1
        ? navIds[currentNavIdx + 1]
        : null;
    const prevGrammar = prevGrammarId ? data?.grammars[String(prevGrammarId)] || null : null;
    const nextGrammar = nextGrammarId ? data?.grammars[String(nextGrammarId)] || null : null;
    const currentDone = Boolean(
      isScopedTarget &&
        targetScope?.taskKey &&
        scheduleDone?.[`${targetScope.taskKey}_g${activeGrammar.id}`]
    );

    const goToGrammar = (gid: number) => {
      onSelectGrammar(gid);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    return (
      <div
        className={`px-[14px] pt-2 pb-6 space-y-3 ${showFg ? '' : 'nofg'} ${showAr ? '' : 'noar'}`}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={fromQuizLabel ? returnFromGrammarToQuiz : () => onSelectGrammar(null)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-accent py-1"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{fromQuizLabel ? `Kembali ke ${fromQuizLabel}` : 'Kembali'}</span>
          </button>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowFg((v) => !v)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border flex items-center gap-1 ${
                showFg
                  ? 'bg-primary-soft text-accent border-primary'
                  : 'bg-surface text-muted border-line'
              }`}
            >
              {showFg ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              Furigana
            </button>
            <button
              type="button"
              onClick={() => setShowAr((v) => !v)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                showAr
                  ? 'bg-primary-soft text-accent border-primary'
                  : 'bg-surface text-muted border-line'
              }`}
            >
              Arti
            </button>
          </div>
        </div>

        {/* Target Session Banner with clickable 3-pattern progress dots */}
        {isScopedTarget && targetScope && (
          <div className="rounded-[18px] p-3 border bg-[var(--hero-bg)] border-[var(--hero-border)] text-[var(--hero-ink)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {onBackToTarget && (
                  <button
                    type="button"
                    onClick={onBackToTarget}
                    className="px-2.5 py-1 rounded-full bg-[var(--hero-chip-bg)] text-[10.5px] font-bold inline-flex items-center gap-1 shrink-0 active:opacity-80"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    <span>Target</span>
                  </button>
                )}
                <div className="min-w-0">
                  <div className="text-[11px] font-extrabold leading-tight truncate">
                    Pola {currentNavIdx + 1} / {navIds.length}
                  </div>
                  <div className="text-[10px] text-[var(--hero-muted)] truncate">
                    {targetScope.label}
                  </div>
                </div>
              </div>

              {onToggleTargetGrammarDone && targetScope.taskKey && (
                <button
                  type="button"
                  onClick={() => onToggleTargetGrammarDone(activeGrammar.id)}
                  aria-pressed={currentDone}
                  className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold inline-flex items-center gap-1 shrink-0 transition active:scale-95 ${
                    currentDone
                      ? 'bg-emerald-500 text-white'
                      : 'bg-[var(--hero-cta-bg)] text-[var(--hero-cta-ink)]'
                  }`}
                >
                  <Check className="w-3 h-3 stroke-[3]" />
                  <span>{currentDone ? 'Paham' : 'Tandai Paham'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {navIds.map((gid, i) => {
                const isCur = gid === activeGrammar.id;
                const isItemDone = Boolean(
                  targetScope.taskKey && scheduleDone?.[`${targetScope.taskKey}_g${gid}`]
                );
                return (
                  <button
                    key={gid}
                    type="button"
                    onClick={() => goToGrammar(gid)}
                    aria-label={`Buka pola ${i + 1} dari ${navIds.length}`}
                    className={`flex-1 h-1.5 rounded-full transition ${
                      isCur
                        ? 'bg-[var(--hero-accent)]'
                        : isItemDone
                          ? 'bg-emerald-400'
                          : 'bg-[var(--hero-track)]'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        )}

        <div className="ocean-card p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-primary-soft text-accent">
              BUNPOU {level.toUpperCase()}
            </span>

            {!fromQuizLabel && navIds.length > 1 && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={prevGrammarId === null}
                  onClick={() => prevGrammarId !== null && goToGrammar(prevGrammarId)}
                  aria-label="Pola sebelumnya"
                  className="w-7 h-7 rounded-full border border-line bg-subtle flex items-center justify-center text-ink disabled:opacity-35"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-bold text-muted tabular-nums px-1">
                  {currentNavIdx + 1}/{navIds.length}
                </span>
                <button
                  type="button"
                  disabled={nextGrammarId === null}
                  onClick={() => nextGrammarId !== null && goToGrammar(nextGrammarId)}
                  aria-label="Pola berikutnya"
                  className="w-7 h-7 rounded-full border border-line bg-subtle flex items-center justify-center text-ink disabled:opacity-35"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
          <h2
            className="text-2xl font-extrabold text-ink leading-snug"
            dangerouslySetInnerHTML={{ __html: renderBunpouMarkup(activeGrammar.t) }}
          />
          <p className="text-sm font-semibold text-accent">{activeGrammar.a}</p>
        </div>

        {activeGrammar.ab && activeGrammar.ab.length > 0 && (
          <div className="ocean-card p-4 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-muted">Penjelasan</h3>
            <ul className="space-y-1.5 text-sm text-[var(--ink-body)] list-disc pl-4">
              {activeGrammar.ab.map((line, i) => (
                <li
                  key={i}
                  dangerouslySetInnerHTML={{ __html: renderBunpouMarkup(line) }}
                />
              ))}
            </ul>
          </div>
        )}

        {activeGrammar.r && activeGrammar.r.length > 0 && (
          <div className="ocean-card p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wide text-muted">
              Pola Pembentukan
            </h3>
            {activeGrammar.r.map(([label, items], i) => (
              <div key={i} className="space-y-1.5">
                <div
                  className="text-xs font-bold text-ink px-2.5 py-1 rounded-lg bg-subtle inline-block"
                  dangerouslySetInnerHTML={{ __html: renderBunpouMarkup(label) }}
                />
                <div className="space-y-1 pl-1">
                  {(items || []).map((ex, j) => (
                    <div
                      key={j}
                      className="text-xs text-[var(--ink-body)] leading-relaxed"
                      dangerouslySetInnerHTML={{ __html: renderBunpouMarkup(ex) }}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {activeGrammar.c && activeGrammar.c.length > 0 && (
          <div className="ocean-card p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wide text-muted">
              Contoh Kalimat
            </h3>
            <div className="space-y-2.5">
              {activeGrammar.c.map(([jp, idText], i) => (
                <div key={i} className="p-3 rounded-xl bg-subtle border border-line space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className="text-sm leading-[1.9] text-ink flex-1"
                      dangerouslySetInnerHTML={{ __html: renderBunpouMarkup(jp) }}
                    />
                    <button
                      type="button"
                      onClick={() => speakJapanese(jp, ttsRate)}
                      className="w-8 h-8 rounded-full bg-surface border border-line text-accent flex items-center justify-center shrink-0"
                      aria-label="Putar contoh kalimat"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="ex-id text-xs text-muted">{idText}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {fromQuizLabel ? (
          <button
            type="button"
            onClick={returnFromGrammarToQuiz}
            className="w-full py-3 rounded-full bg-primary text-white text-sm font-bold flex items-center justify-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke {fromQuizLabel}</span>
          </button>
        ) : (
          navIds.length > 0 && (
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={prevGrammarId === null}
                onClick={() => prevGrammarId !== null && goToGrammar(prevGrammarId)}
                className="rounded-[18px] px-3.5 py-3 bg-surface border border-line text-ink text-left transition active:scale-[0.98] disabled:opacity-40"
              >
                <div className="text-[10.5px] font-bold text-muted flex items-center gap-1">
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Sebelumnya</span>
                </div>
                <div className="text-xs font-extrabold truncate mt-0.5">
                  {prevGrammar ? formatGrammarLabel(prevGrammar.t) : 'Awal daftar'}
                </div>
              </button>

              {nextGrammarId !== null && nextGrammar ? (
                <button
                  type="button"
                  onClick={() => goToGrammar(nextGrammarId)}
                  className="rounded-[18px] px-3.5 py-3 bg-navy text-navy-text text-right shadow-sm transition active:scale-[0.98]"
                >
                  <div className="text-[10.5px] font-bold opacity-80 flex items-center justify-end gap-1">
                    <span>Selanjutnya</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-xs font-extrabold truncate mt-0.5">
                    {formatGrammarLabel(nextGrammar.t)}
                  </div>
                </button>
              ) : isScopedTarget && onBackToTarget ? (
                <button
                  type="button"
                  onClick={() =>
                    onCompleteTargetGrammarAndReturn
                      ? onCompleteTargetGrammarAndReturn(activeGrammar.id)
                      : onBackToTarget()
                  }
                  className="rounded-[18px] px-3.5 py-3 bg-emerald-600 text-white text-right shadow-sm transition active:scale-[0.98]"
                >
                  <div className="text-[10.5px] font-bold opacity-90 flex items-center justify-end gap-1">
                    <span>Selesai</span>
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                  <div className="text-xs font-extrabold truncate mt-0.5">
                    Kembali ke Target
                  </div>
                </button>
              ) : resolvedChapter && resolvedChapter.shortQuiz.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    onSelectGrammar(null);
                    if (activeChapter?.num === resolvedChapter.num) {
                      startQuiz('short');
                    }
                  }}
                  className="rounded-[18px] px-3.5 py-3 bg-primary text-white text-right shadow-sm transition active:scale-[0.98]"
                >
                  <div className="text-[10.5px] font-bold opacity-90 flex items-center justify-end gap-1">
                    <span>Lanjut</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-xs font-extrabold truncate mt-0.5">
                    Kuis {resolvedChapter.label}
                  </div>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelectGrammar(null)}
                  className="rounded-[18px] px-3.5 py-3 bg-primary text-white text-right shadow-sm transition active:scale-[0.98]"
                >
                  <div className="text-[10.5px] font-bold opacity-90 flex items-center justify-end gap-1">
                    <span>Selesai</span>
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                  <div className="text-xs font-extrabold truncate mt-0.5">
                    Daftar Pola
                  </div>
                </button>
              )}
            </div>
          )
        )}
      </div>
    );
  }

  // Chapter quiz / simulation view
  if (quizActive && activeChapter && data) {
    const isSim = quizActive.kind === 'sim';
    const questions = isSim ? activeChapter.simQuiz : activeChapter.shortQuiz;
    const total = questions.length;
    const answeredCount = Object.keys(quizActive.answers).length;
    const unansweredCount = total - answeredCount;
    const flaggedCount = Object.values(quizActive.flags).filter(Boolean).length;
    const correctCount = questions.reduce(
      (acc, q, idx) => acc + (quizActive.answers[idx] === q.answer ? 1 : 0),
      0
    );
    const wrongCount = total - correctCount;
    const score = total > 0 ? Math.round((correctCount / total) * 100) : 0;

    // Group indices by mondai for Simulasi map & quick nav
    const mondaiGroups: Array<{ mondai: number; label: string; items: number[] }> = [];
    if (isSim) {
      questions.forEach((q, idx) => {
        const m = q.mondai || 1;
        const last = mondaiGroups[mondaiGroups.length - 1];
        if (!last || last.mondai !== m) {
          mondaiGroups.push({ mondai: m, label: `問題${m}`, items: [idx] });
        } else {
          last.items.push(idx);
        }
      });
    }

    function handlePickShort(idx: number, ci: number) {
      if (!quizActive || quizActive.answers[idx] !== undefined) return;
      const nextAnswers = { ...quizActive.answers, [idx]: ci };
      const allDone = Object.keys(nextAnswers).length === total;
      const nextState: QuizActiveState = {
        ...quizActive,
        answers: nextAnswers,
        submitted: allDone,
        historySaved: quizActive.historySaved || allDone,
      };
      if (allDone && !quizActive.historySaved) {
        recordHistory({ ...quizActive, answers: nextAnswers }, questions);
      }
      setQuizActive(nextState);
    }

    function handlePickSim(idx: number, ci: number) {
      if (!quizActive || quizActive.submitted) return;
      setQuizActive({
        ...quizActive,
        armFinish: false,
        answers: { ...quizActive.answers, [idx]: ci },
      });
    }

    function handleSubmitSim() {
      if (!quizActive || quizActive.submitted) return;
      if (unansweredCount > 0 && !quizActive.armFinish) {
        setQuizActive({ ...quizActive, armFinish: true });
        return;
      }
      const openExplanations: Record<number, boolean> = {};
      questions.forEach((q, idx) => {
        openExplanations[idx] = quizActive.answers[idx] !== q.answer;
      });
      if (!quizActive.historySaved) {
        recordHistory(quizActive, questions);
      }
      setNavOpen(false);
      setQuizActive({
        ...quizActive,
        submitted: true,
        armFinish: false,
        historySaved: true,
        resultFilter: 'all',
        openExplanations,
      });
      window.scrollTo({ top: 0, behavior: 'auto' });
    }

    function jumpToQuestion(idx: number) {
      setNavOpen(false);
      const needsFilterReset = quizActive?.submitted && quizActive.resultFilter === 'wrong';
      if (needsFilterReset) {
        setQuizActive((prev) => (prev ? { ...prev, resultFilter: 'all' } : prev));
      }
      setTimeout(
        () => {
          const el = document.getElementById(`bunpou-q-${idx}`);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        },
        needsFilterReset ? 50 : 0
      );
    }

    const allExplanationsOpen =
      total > 0 && questions.every((_, idx) => Boolean(quizActive.openExplanations[idx]));

    function toggleAllExplanations() {
      if (!quizActive) return;
      const nextVal = !allExplanationsOpen;
      const nextMap: Record<number, boolean> = {};
      questions.forEach((q, idx) => {
        if (quizActive.resultFilter === 'wrong' && quizActive.answers[idx] === q.answer) {
          nextMap[idx] = Boolean(quizActive.openExplanations[idx]);
        } else {
          nextMap[idx] = nextVal;
        }
      });
      setQuizActive({ ...quizActive, openExplanations: nextMap });
    }

    function renderPassageHtml(): string {
      if (!activeChapter?.simPassage) return '';
      const withSlots = activeChapter.simPassage.text.replace(/\{\{(\d+)\}\}/g, (_, numStr) => {
        const num = Number(numStr);
        const q = questions[num - 1];
        if (quizActive?.submitted && q) {
          const ansMarkup = renderBunpouMarkup(q.choices[q.answer] || '');
          return `<span class="bk fill"><b>${num}</b> ${ansMarkup}</span>`;
        }
        return `<span class="bk">${num}</span>`;
      });
      return renderBunpouMarkup(withSlots);
    }

    function renderExplanationBody(q: BunpouQuizItem, qIdx: number, so: StarOrderInfo | null) {
      let expHtml = q.explanation || '';
      if (so) {
        const numbered = so.idx.map((n, i) => (i === so.star ? `${n} ★` : String(n))).join(' → ');
        expHtml = expHtml.replace(so.matched, `Urutan jawaban:</b><br>${numbered}`);
      }
      const hasEmbeddedArti = /<b>\s*Arti:\s*<\/b>/i.test(expHtml);
      const linkedGrammar = q.grammarId ? data?.grammars[String(q.grammarId)] : null;

      return (
        <div className="space-y-2 text-xs text-[var(--ink-body)] leading-relaxed exam-rich">
          <div dangerouslySetInnerHTML={{ __html: renderBunpouMarkup(expHtml) }} />
          {q.translation && !hasEmbeddedArti && (
            <div className="text-muted">
              <b>Arti:</b> {q.translation}
            </div>
          )}
          {linkedGrammar && (
            <button
              type="button"
              onClick={() => openGrammarFromQuiz(linkedGrammar.id, qIdx)}
              className="inline-flex items-center gap-1 text-xs font-bold text-accent pt-1 hover:underline"
            >
              <span>Lihat pembahasan ～{formatGrammarLabel(linkedGrammar.t)} →</span>
            </button>
          )}
        </div>
      );
    }

    let lastMondai = 0;

    return (
      <div className={`px-[14px] pt-2 pb-8 space-y-3 ${showFg ? '' : 'nofg'}`}>
        {/* Sticky Top Bar */}
        <div className="ocean-card p-3 sticky top-[calc(max(12px,env(safe-area-inset-top))+51px)] z-20 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setNavOpen(false);
                setQuizActive(null);
              }}
              className="inline-flex items-center gap-1 text-xs font-bold text-accent min-w-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {isSim
                  ? `JLPT ${level.toUpperCase()} · 文法 · ${activeChapter.label}`
                  : `Kuis Singkat · ${activeChapter.label}`}
              </span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowFg((v) => !v)}
                className={`px-2 py-1 rounded-full text-[11px] font-semibold border flex items-center gap-1 ${
                  showFg
                    ? 'bg-primary-soft text-accent border-primary'
                    : 'bg-canvas text-muted border-line'
                }`}
                aria-label="Toggle furigana"
              >
                {showFg ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                <span>Furigana</span>
              </button>
              {isSim && (
                <button
                  type="button"
                  onClick={() => setNavOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-line bg-canvas text-[11px] font-bold text-ink"
                  aria-label="Buka peta nomor soal"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Peta</span>
                </button>
              )}
            </div>
          </div>

          {!quizActive.submitted && (
            <>
              <div className="h-1.5 rounded-full bg-subtle overflow-hidden">
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${(answeredCount / Math.max(1, total)) * 100}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted tabular-nums">
                <span>
                  Terjawab {answeredCount} / {total}
                </span>
                {isSim && flaggedCount > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-amber-600 font-bold">
                    <Flag className="w-3 h-3 fill-current" />
                    Ditandai ({flaggedCount})
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {/* Short quiz intro */}
        {!isSim && !quizActive.submitted && (
          <div className="px-3.5 py-2 rounded-xl bg-subtle text-xs text-muted">
            Pilih jawaban yang paling tepat. Hasil dan penjelasan langsung muncul setelah kamu memilih.
          </div>
        )}

        {/* Short quiz finished score banner */}
        {!isSim && quizActive.submitted && (
          <div className="ocean-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs text-muted">Hasil Kuis Singkat · {activeChapter.label}</div>
                <div className="text-2xl font-extrabold text-ink tabular-nums">
                  {correctCount} / {total} ({score}%)
                </div>
              </div>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                  score >= 70 ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'
                }`}
              >
                Tersimpan
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => startQuiz('short')}
                className="py-2.5 rounded-xl bg-canvas border border-line text-xs font-bold text-ink flex items-center justify-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Ulangi Kuis</span>
              </button>
              {activeChapter.simQuiz.length > 0 ? (
                <button
                  type="button"
                  onClick={() => startQuiz('sim')}
                  className="py-2.5 rounded-xl bg-navy text-navy-text text-xs font-bold"
                >
                  Simulasi {activeChapter.label} →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setQuizActive(null)}
                  className="py-2.5 rounded-xl bg-primary text-white text-xs font-bold"
                >
                  Kembali ke Bab
                </button>
              )}
            </div>
          </div>
        )}

        {/* Simulasi Finished Results Dashboard */}
        {isSim && quizActive.submitted && (
          <div className="ocean-card p-4 space-y-3.5">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-accent">
                Hasil Simulasi · {activeChapter.label}
              </div>
              <div className="text-2xl font-extrabold text-ink tabular-nums mt-0.5">
                {correctCount} / {total}{' '}
                <span className="text-sm font-bold text-muted">({score}% benar)</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="p-2.5 rounded-xl bg-success-soft text-center">
                <div className="text-lg font-extrabold text-success tabular-nums">
                  {correctCount}
                </div>
                <div className="text-[10px] font-semibold text-success">Benar</div>
              </div>
              <div className="p-2.5 rounded-xl bg-danger-soft text-center">
                <div className="text-lg font-extrabold text-danger tabular-nums">
                  {wrongCount}
                </div>
                <div className="text-[10px] font-semibold text-danger">Salah</div>
              </div>
              <div className="p-2.5 rounded-xl bg-subtle text-center">
                <div className="text-lg font-extrabold text-ink tabular-nums">
                  {unansweredCount}
                </div>
                <div className="text-[10px] font-semibold text-muted">Belum dijawab</div>
              </div>
            </div>

            <div className="space-y-2">
              {mondaiGroups.map((group) => (
                <div key={group.mondai} className="space-y-1.5">
                  <div className="text-[11px] font-bold text-muted">{group.label}</div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {group.items.map((idx) => {
                      const picked = quizActive.answers[idx];
                      const isUn = picked === undefined;
                      const isOk = picked === questions[idx].answer;
                      const flagged = Boolean(quizActive.flags[idx]);
                      const cls = isUn
                        ? 'bg-amber-500/15 border-amber-500/60 text-amber-600'
                        : isOk
                          ? 'bg-success-soft border-success text-success'
                          : 'bg-danger-soft border-danger text-danger';
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => jumpToQuestion(idx)}
                          className={`relative h-8 rounded-lg border text-xs font-bold tabular-nums ${cls}`}
                        >
                          {idx + 1}
                          {flagged && (
                            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 border border-surface" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <div className="inline-flex p-0.5 rounded-xl bg-canvas border border-line">
                <button
                  type="button"
                  onClick={() => setQuizActive({ ...quizActive, resultFilter: 'all' })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                    quizActive.resultFilter === 'all' ? 'bg-primary text-white' : 'text-muted'
                  }`}
                >
                  Semua ({total})
                </button>
                <button
                  type="button"
                  onClick={() => setQuizActive({ ...quizActive, resultFilter: 'wrong' })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                    quizActive.resultFilter === 'wrong' ? 'bg-danger text-white' : 'text-muted'
                  }`}
                >
                  Salah &amp; Kosong ({wrongCount})
                </button>
              </div>
              <button
                type="button"
                onClick={toggleAllExplanations}
                className="px-3 py-1.5 rounded-xl border border-line bg-canvas text-[11px] font-bold text-ink"
              >
                {allExplanationsOpen ? 'Tutup Semua' : 'Buka Semua'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => startQuiz('sim')}
                className="py-2.5 rounded-xl bg-primary text-white text-xs font-bold flex items-center justify-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Ulangi Simulasi</span>
              </button>
              <button
                type="button"
                onClick={() => setQuizActive(null)}
                className="py-2.5 rounded-xl bg-navy text-navy-text text-xs font-bold"
              >
                Kembali ke Bab
              </button>
            </div>
          </div>
        )}

        {/* Question Cards */}
        <div className="space-y-3">
          {questions.map((q, idx) => {
            const chosen = quizActive.answers[idx];
            const isUnanswered = chosen === undefined;
            const isRight = chosen === q.answer;
            const isRevealed = isSim ? quizActive.submitted : !isUnanswered;
            const flagged = Boolean(quizActive.flags[idx]);
            const so = isSim ? parseStarOrder(q) : null;

            if (isSim && quizActive.submitted && quizActive.resultFilter === 'wrong' && isRight) {
              return null;
            }

            const mondai = q.mondai || 0;
            const showMondaiHeader = Boolean(isSim && mondai && mondai !== lastMondai);
            if (mondai && mondai !== lastMondai) {
              lastMondai = mondai;
            }
            const mondaiMeta = showMondaiHeader ? getBunpouMondaiMeta(mondai) : null;

            let promptMarkup = renderBunpouMarkup(q.prompt);
            if (isSim && quizActive.submitted && so) {
              let slotIdx = 0;
              promptMarkup = promptMarkup.replace(/＿＿＿|＿★＿/g, () => {
                const i = slotIdx++;
                const n = so.idx[i];
                if (!n) return '＿＿＿';
                return i === so.star
                  ? `<span class="sn st1">${n}</span>`
                  : `<span class="sn">${n}</span>`;
              });
            }

            const labels = isSim && mondai >= 2 ? '1234' : mondai === 2 ? '1234' : 'abcd';
            const expOpen = isSim ? Boolean(quizActive.openExplanations[idx]) : true;

            const cardBorder = isRevealed
              ? isUnanswered
                ? 'border-amber-500/60'
                : isRight
                  ? 'border-success/50'
                  : 'border-danger/50'
              : flagged
                ? 'border-amber-500/70'
                : '';

            return (
              <div key={idx} className="space-y-2.5">
                {mondaiMeta && (
                  <div className="space-y-2.5 pt-1">
                    <div className="px-3.5 py-2.5 rounded-2xl bg-subtle border border-line">
                      <div className="text-xs font-extrabold text-ink leading-relaxed">
                        {mondaiMeta.title}
                      </div>
                      <div className="text-[11px] text-muted mt-0.5 leading-snug">
                        {mondaiMeta.instruction}
                      </div>
                    </div>

                    {mondai === 3 && activeChapter.simPassage && (
                      <div className="ocean-card p-4 space-y-3">
                        <div
                          className="text-sm text-ink leading-[2.25] space-y-2 exam-rich"
                          dangerouslySetInnerHTML={{ __html: renderPassageHtml() }}
                        />
                        {quizActive.submitted && activeChapter.simPassage.translation && (
                          <div className="rounded-xl border border-line bg-subtle/60 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setPassageTransOpen((v) => !v)}
                              className="w-full px-3 py-2 flex items-center justify-between text-xs font-bold text-ink"
                              aria-expanded={passageTransOpen}
                            >
                              <span>Terjemahan teks</span>
                              {passageTransOpen ? (
                                <ChevronUp className="w-4 h-4 text-muted" />
                              ) : (
                                <ChevronDown className="w-4 h-4 text-muted" />
                              )}
                            </button>
                            {passageTransOpen && (
                              <div
                                className="px-3 pb-3 pt-1.5 border-t border-line/70 text-xs text-[var(--ink-body)] leading-relaxed exam-rich"
                                dangerouslySetInnerHTML={{
                                  __html: renderBunpouMarkup(activeChapter.simPassage.translation),
                                }}
                              />
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <article
                  id={`bunpou-q-${idx}`}
                  className={`ocean-card p-3.5 space-y-2.5 scroll-mt-[156px] ${cardBorder}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <span className="inline-flex items-center justify-center min-w-[26px] h-[26px] px-1.5 rounded-lg bg-primary-soft text-accent text-xs font-extrabold tabular-nums shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <div
                        className="text-sm font-medium text-ink leading-[2.05] min-w-0 flex-1"
                        dangerouslySetInnerHTML={{ __html: promptMarkup }}
                      />
                    </div>
                    {isSim && (
                      <button
                        type="button"
                        disabled={quizActive.submitted}
                        onClick={() =>
                          setQuizActive({
                            ...quizActive,
                            flags: { ...quizActive.flags, [idx]: !flagged },
                          })
                        }
                        className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition ${
                          flagged
                            ? 'bg-amber-500 border-amber-500 text-white'
                            : 'bg-canvas border-line text-muted'
                        } disabled:opacity-70`}
                        aria-label={flagged ? 'Hapus tanda soal' : 'Tandai soal'}
                        aria-pressed={flagged}
                      >
                        <Flag className={`w-3.5 h-3.5 ${flagged ? 'fill-current' : ''}`} />
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {q.choices.map((c, ci) => {
                      const isPicked = chosen === ci;
                      const isCorrectChoice = ci === q.answer;
                      let cls = 'bg-canvas border-line text-ink';
                      let badgeCls = 'bg-subtle text-muted';

                      if (isRevealed) {
                        if (isCorrectChoice) {
                          cls = 'bg-success-soft border-success text-success font-bold';
                          badgeCls = 'bg-success text-white';
                        } else if (isPicked) {
                          cls = 'bg-danger-soft border-danger text-danger';
                          badgeCls = 'bg-danger text-white';
                        }
                      } else if (isPicked) {
                        cls = 'bg-primary-soft border-primary text-ink font-bold';
                        badgeCls = 'bg-primary text-white';
                      }

                      return (
                        <button
                          key={ci}
                          type="button"
                          disabled={isSim ? quizActive.submitted : !isUnanswered}
                          onClick={() =>
                            isSim ? handlePickSim(idx, ci) : handlePickShort(idx, ci)
                          }
                          className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs leading-[1.85] flex items-center gap-2.5 transition ${cls}`}
                        >
                          <span
                            className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${badgeCls}`}
                          >
                            {labels[ci]}
                          </span>
                          <span
                            className="min-w-0 flex-1"
                            dangerouslySetInnerHTML={{ __html: renderBunpouMarkup(c) }}
                          />
                        </button>
                      );
                    })}
                  </div>

                  {isRevealed && (
                    <div className="space-y-2 pt-1">
                      {isSim && (
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span
                            className={
                              isUnanswered
                                ? 'text-amber-600'
                                : isRight
                                  ? 'text-success'
                                  : 'text-danger'
                            }
                          >
                            Points: {isRight ? '1' : '0'} / 1
                            {isUnanswered ? ' · belum dijawab' : ''}
                          </span>
                          <span className="text-muted">Kunci: {labels[q.answer]}</span>
                        </div>
                      )}

                      {isSim ? (
                        <div className="rounded-xl border border-line bg-subtle/60 overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              setQuizActive({
                                ...quizActive,
                                openExplanations: {
                                  ...quizActive.openExplanations,
                                  [idx]: !expOpen,
                                },
                              })
                            }
                            className="w-full px-3 py-2 flex items-center justify-between text-xs font-bold text-ink"
                            aria-expanded={expOpen}
                          >
                            <span>Penjelasan</span>
                            {expOpen ? (
                              <ChevronUp className="w-4 h-4 text-muted" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-muted" />
                            )}
                          </button>
                          {expOpen && (
                            <div className="px-3 pb-3 pt-1.5 border-t border-line/70">
                              {renderExplanationBody(q, idx, so)}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="p-3 rounded-xl bg-subtle/70 border border-line">
                          {renderExplanationBody(q, idx, null)}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              </div>
            );
          })}

          {isSim && quizActive.submitted && quizActive.resultFilter === 'wrong' && wrongCount === 0 && (
            <div className="ocean-card py-10 px-4 text-center space-y-1">
              <div className="text-sm font-bold text-success">Sempurna!</div>
              <p className="text-xs text-muted">
                Tidak ada soal salah atau kosong pada simulasi ini.
              </p>
            </div>
          )}
        </div>

        {/* Bottom Submit / Back Actions */}
        {isSim && !quizActive.submitted && (
          <button
            type="button"
            onClick={handleSubmitSim}
            className={`w-full py-3.5 rounded-2xl text-sm font-bold transition ${
              quizActive.armFinish && unansweredCount > 0
                ? 'bg-amber-500 text-white'
                : 'bg-primary text-white'
            }`}
          >
            {quizActive.armFinish && unansweredCount > 0
              ? `Masih ${unansweredCount} soal kosong. Ketuk lagi untuk selesai`
              : 'Selesai & Nilai Simulasi'}
          </button>
        )}

        {isSim && quizActive.submitted && (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => startQuiz('sim')}
              className="py-3 rounded-2xl bg-primary text-white text-sm font-bold"
            >
              Ulangi Simulasi
            </button>
            <button
              type="button"
              onClick={() => setQuizActive(null)}
              className="py-3 rounded-2xl bg-navy text-navy-text text-sm font-bold"
            >
              Kembali ke Bab
            </button>
          </div>
        )}

        {/* Quick Nav Drawer Sheet for Simulasi */}
        {isSim && navOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center"
            onClick={() => setNavOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Peta nomor soal Bunpou"
          >
            <div
              className="w-full max-w-lg max-h-[82vh] bg-surface rounded-t-3xl border-t border-line flex flex-col overflow-hidden animate-slide-up safe-bottom"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-line flex items-center justify-between">
                <div>
                  <div className="text-sm font-bold text-ink">Navigasi Nomor Soal</div>
                  <div className="text-[11px] text-muted">
                    {quizActive.submitted
                      ? 'Hijau: Benar · Merah: Salah · Kuning: Kosong'
                      : `Terjawab ${answeredCount}/${total} · Ditandai ${flaggedCount}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setNavOpen(false)}
                  className="w-8 h-8 rounded-full border border-line bg-canvas flex items-center justify-center text-ink"
                  aria-label="Tutup peta soal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 overflow-y-auto space-y-3">
                {mondaiGroups.map((group) => (
                  <div key={group.mondai} className="space-y-1.5">
                    <div className="text-[11px] font-bold text-muted">{group.label}</div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {group.items.map((idx) => {
                        const picked = quizActive.answers[idx];
                        const isUn = picked === undefined;
                        const isOk = picked === questions[idx].answer;
                        const flagged = Boolean(quizActive.flags[idx]);
                        let cls = 'bg-canvas border-line text-muted';
                        if (quizActive.submitted) {
                          cls = isUn
                            ? 'bg-amber-500/15 border-amber-500/60 text-amber-600'
                            : isOk
                              ? 'bg-success-soft border-success text-success'
                              : 'bg-danger-soft border-danger text-danger';
                        } else if (picked !== undefined) {
                          cls = 'bg-primary-soft border-primary text-accent';
                        }
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => jumpToQuestion(idx)}
                            className={`relative h-9 rounded-lg border text-xs font-bold tabular-nums ${cls}`}
                          >
                            {idx + 1}
                            {flagged && (
                              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 border border-surface" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Chapter detail (list of grammars in chapter)
  if (activeChapter && data) {
    return (
      <div className="px-[14px] pt-2 pb-6 space-y-3">
        <button
          type="button"
          onClick={() => onSelectChapter(null)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-accent py-1"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Semua Bab {level.toUpperCase()}</span>
        </button>

        <div className="ocean-card p-4 space-y-1">
          <div className="text-xs font-bold text-accent">{activeChapter.label}</div>
          <h2 className="text-lg font-extrabold text-ink">{activeChapter.title}</h2>
          {activeChapter.jpTitle && (
            <div
              className="text-xs text-muted"
              dangerouslySetInnerHTML={{ __html: renderBunpouMarkup(activeChapter.jpTitle) }}
            />
          )}
          <p className="text-xs text-muted pt-1">{activeChapter.desc}</p>
        </div>

        {(activeChapter.shortQuiz.length > 0 || activeChapter.simQuiz.length > 0) && (
          <div className="grid grid-cols-2 gap-2.5">
            {activeChapter.shortQuiz.length > 0 && (
              <button
                type="button"
                onClick={() => startQuiz('short')}
                className="py-2.5 px-3 rounded-2xl bg-primary text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>Kuis ({activeChapter.shortQuiz.length})</span>
              </button>
            )}
            {activeChapter.simQuiz.length > 0 && (
              <button
                type="button"
                onClick={() => startQuiz('sim')}
                className="py-2.5 px-3 rounded-2xl bg-navy text-navy-text text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>Simulasi ({activeChapter.simQuiz.length})</span>
              </button>
            )}
          </div>
        )}

        <div className="space-y-2">
          {activeChapter.grammarIds.map((gid) => {
            const g = data.grammars[String(gid)];
            if (!g) return null;
            return (
              <button
                key={gid}
                type="button"
                onClick={() => onSelectGrammar(gid)}
                className="ocean-card w-full p-3.5 text-left flex items-center justify-between gap-2 active:scale-[0.99] transition"
              >
                <div className="min-w-0 flex-1">
                  <div
                    className="text-base font-bold text-ink"
                    dangerouslySetInnerHTML={{ __html: renderBunpouMarkup(g.t) }}
                  />
                  <div className="text-xs text-muted mt-0.5">{g.a}</div>
                </div>
                <ChevronRight className="w-4 h-4 text-muted shrink-0" />
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Chapter list + search
  return (
    <div className="px-[14px] pt-2 pb-6 space-y-3">
      <div className="flex items-center gap-2">
        {(['n4', 'n3', 'n2'] as JlptLevel[]).map((lv) => (
          <button
            key={lv}
            type="button"
            onClick={() => onChangeLevel(lv)}
            className={`flex-1 py-2 rounded-full text-xs font-bold border transition ${
              level === lv
                ? 'bg-navy text-navy-text border-navy'
                : 'bg-surface text-ink border-line'
            }`}
          >
            {lv.toUpperCase()}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-surface border border-line">
        <Search className="w-4 h-4 text-muted shrink-0" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Cari pola bunpou ${level.toUpperCase()}…`}
          className="flex-1 bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none min-w-0"
        />
      </div>

      <div className="space-y-2.5">
        {filteredChapters.map((ch) => (
          <button
            key={ch.num}
            type="button"
            onClick={() => onSelectChapter(ch.num)}
            className="ocean-card w-full p-3.5 text-left flex items-center justify-between gap-3 active:scale-[0.99] transition"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-accent">{ch.label}</span>
                {ch.jpTitle && (
                  <span
                    className="text-[11px] text-muted truncate"
                    dangerouslySetInnerHTML={{ __html: renderBunpouMarkup(ch.jpTitle) }}
                  />
                )}
              </div>
              <div className="text-sm font-bold text-ink mt-0.5">{ch.title}</div>
              <div className="text-xs text-muted line-clamp-2 mt-0.5">{ch.desc}</div>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-primary-soft text-accent shrink-0">
              {ch.grammarIds.length} pola
            </span>
          </button>
        ))}
        {filteredChapters.length === 0 && (
          <div className="ocean-card py-10 text-center text-xs text-muted">
            Pola tidak ditemukan.
          </div>
        )}
      </div>
    </div>
  );
}
