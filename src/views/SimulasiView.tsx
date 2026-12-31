import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Play,
  AlertCircle,
  History,
  Volume2,
  Trash2,
  Layers,
  ChevronDown,
  ChevronUp,
  Flag,
  LayoutGrid,
  List,
  X,
  RotateCcw,
} from 'lucide-react';
import type {
  DatasetKey,
  DifficultWord,
  KotobaDataset,
  KotobaWord,
  QuizHistoryItem,
  QuizQuestion,
} from '../types';
import {
  buildAutoQuiz,
  buildKotobaExplanation,
  formatChoiceMarkup,
  getKotobaSectionMeta,
} from '../services/quizEngine';
import {
  formatDateShort,
  formatDayName,
  formatDuration,
  getDatasetLabel,
  stripHtml,
} from '../utils/format';
import { speakJapanese } from '../services/tts';

interface SimulasiViewProps {
  datasetKey: DatasetKey;
  data: KotobaDataset | null;
  difficultWords: Record<string, DifficultWord>;
  quizHistory: QuizHistoryItem[];
  ttsRate: 1.0 | 0.8;
  initialSubTab?: 'ujian' | 'sulit' | 'riwayat';
  initialDay?: number;
  onSaveQuizHistory: (item: QuizHistoryItem) => void;
  onAddDifficult: (dataset: DatasetKey, day: number, word: KotobaWord) => void;
  onRemoveDifficult: (key: string) => void;
  onLaunchDifficultFlashcard: () => void;
  onOpenWordFromDifficult: (item: DifficultWord) => void;
}

type ExamSource =
  | { kind: 'day'; day: number }
  | { kind: 'mix'; part: string }
  | { kind: 'difficult' };

interface ActiveExamState {
  title: string;
  day?: number;
  source: ExamSource;
  questions: QuizQuestion[];
  answers: Record<number, number>;
  flags: Record<number, boolean>;
  remainingSec: number;
  totalDurationSec: number;
  startedAt: number;
  finished: boolean;
  timedOut: boolean;
  armFinish: boolean;
  resultFilter: 'all' | 'wrong';
  openExplanations: Record<number, boolean>;
}

export function SimulasiView({
  datasetKey,
  data,
  difficultWords,
  quizHistory,
  ttsRate,
  initialSubTab = 'ujian',
  initialDay,
  onSaveQuizHistory,
  onAddDifficult,
  onRemoveDifficult,
  onLaunchDifficultFlashcard,
  onOpenWordFromDifficult,
}: SimulasiViewProps) {
  const [subTab, setSubTab] = useState<'ujian' | 'sulit' | 'riwayat'>(initialSubTab);
  const [selectedDay, setSelectedDay] = useState(1);
  const [pkgFilter, setPkgFilter] = useState<'all' | 'official' | 'auto' | 'todo'>('all');
  const [sheetFilter, setSheetFilter] = useState<'all' | 'official' | 'auto' | 'done'>('all');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [expandedHistId, setExpandedHistId] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [exam, setExam] = useState<ActiveExamState | null>(null);

  const finishExamRef = useRef<(timedOut?: boolean) => void>(() => {});

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (initialDay && data?.days[String(initialDay)]) {
      setSelectedDay(initialDay);
    }
  }, [initialDay, data]);

  // Keep selectedDay valid when dataset changes
  useEffect(() => {
    if (!data) return;
    if (!data.days[String(selectedDay)]) {
      const firstKey = Object.keys(data.days).sort((a, b) => Number(a) - Number(b))[0];
      if (firstKey) setSelectedDay(Number(firstKey));
    }
  }, [data, selectedDay]);

  // Countdown tick
  useEffect(() => {
    if (!exam || exam.finished) return;
    const id = setInterval(() => {
      setExam((prev) => {
        if (!prev || prev.finished) return prev;
        return { ...prev, remainingSec: Math.max(0, prev.remainingSec - 1) };
      });
    }, 1000);
    return () => clearInterval(id);
  }, [exam?.finished, Boolean(exam)]);

  // Auto-submit safely when timer reaches 0 (avoids stale closures inside setInterval)
  useEffect(() => {
    if (exam && !exam.finished && exam.remainingSec === 0) {
      finishExamRef.current(true);
    }
  }, [exam?.remainingSec, exam?.finished, Boolean(exam)]);

  const dayKeys = useMemo(
    () => (data ? Object.keys(data.days).sort((a, b) => Number(a) - Number(b)) : []),
    [data]
  );

  const allPoolWords = useMemo(
    () => (data ? Object.values(data.days).flat() : []),
    [data]
  );

  const diffList = useMemo(
    () => Object.values(difficultWords).sort((a, b) => b.updatedAt - a.updatedAt),
    [difficultWords]
  );

  const manualDurationSec = data?.level === 'n4' ? 1500 : 1800;
  const manualDurationMin = Math.round(manualDurationSec / 60);

  const { bestScoreByDay, bestScoreByMix } = useMemo(() => {
    const byDay: Record<number, number> = {};
    const byMix: Record<string, number> = {};
    const lvl = data?.level;
    const dayOffset = data?.dayOffset || 0;
    for (const h of quizHistory) {
      if (h.mode !== 'kotoba') continue;
      if (h.dataset ? h.dataset !== datasetKey : Boolean(lvl && h.level !== lvl)) continue;
      const mixMatch = String(h.title || '').match(/Part\s+([A-Za-z0-9]+)/i);
      if (mixMatch) {
        const part = mixMatch[1];
        byMix[part] = byMix[part] !== undefined ? Math.max(byMix[part], h.score) : h.score;
        continue;
      }
      const dayMatch = String(h.title || '').match(/(?:Hari|Bab)\s+(\d+)\b/i);
      if (dayMatch) {
        const dispNum = Number(dayMatch[1]);
        const internalDay = dispNum - dayOffset;
        if (internalDay > 0) {
          byDay[internalDay] =
            byDay[internalDay] !== undefined
              ? Math.max(byDay[internalDay], h.score)
              : h.score;
        }
      }
    }
    return { bestScoreByDay: byDay, bestScoreByMix: byMix };
  }, [quizHistory, datasetKey, data?.level, data?.dayOffset]);

  const packageList = useMemo(() => {
    const dayLabel = data?.dayLabel || 'Hari';
    const dayOffset = data?.dayOffset || 0;
    return dayKeys.map((dk) => {
      const dayNum = Number(dk);
      const displayNum = dayNum + dayOffset;
      const manualLen = data?.quizzes[dk]?.length || 0;
      const hasManual = manualLen > 0;
      return {
        dayNum,
        displayNum,
        label: `${dayLabel} ${displayNum}`,
        shortBadge: `${dayLabel === 'Bab' ? 'B' : 'H'}${displayNum}`,
        hasManual,
        qCount: hasManual ? manualLen : 20,
        durationMin: hasManual ? manualDurationMin : 15,
        bestScore: bestScoreByDay[dayNum] ?? null,
      };
    });
  }, [dayKeys, data, manualDurationMin, bestScoreByDay]);

  function startDayExam(dayNum: number) {
    if (!data) return;
    const manual = data.quizzes[String(dayNum)];
    const dayLabel = `${data.dayLabel} ${dayNum + data.dayOffset}`;
    setNavOpen(false);
    if (manual && manual.length > 0) {
      setExam({
        title: `Simulasi ${getDatasetLabel(datasetKey)} · ${dayLabel}`,
        day: dayNum,
        source: { kind: 'day', day: dayNum },
        questions: manual,
        answers: {},
        flags: {},
        remainingSec: manualDurationSec,
        totalDurationSec: manualDurationSec,
        startedAt: Date.now(),
        finished: false,
        timedOut: false,
        armFinish: false,
        resultFilter: 'all',
        openExplanations: {},
      });
    } else {
      const words = data.days[String(dayNum)] || [];
      const autoQs = buildAutoQuiz(words, allPoolWords, 20, dayNum);
      if (!autoQs.length) return;
      setExam({
        title: `Latihan Otomatis ${getDatasetLabel(datasetKey)} · ${dayLabel}`,
        day: dayNum,
        source: { kind: 'day', day: dayNum },
        questions: autoQs,
        answers: {},
        flags: {},
        remainingSec: 900,
        totalDurationSec: 900,
        startedAt: Date.now(),
        finished: false,
        timedOut: false,
        armFinish: false,
        resultFilter: 'all',
        openExplanations: {},
      });
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function startMixExam(part: string) {
    if (!data || !data.mixQuizzes[part]) return;
    setNavOpen(false);
    setExam({
      title: `Simulasi Gabungan ${getDatasetLabel(datasetKey)} · Part ${part}`,
      source: { kind: 'mix', part },
      questions: data.mixQuizzes[part],
      answers: {},
      flags: {},
      remainingSec: manualDurationSec,
      totalDurationSec: manualDurationSec,
      startedAt: Date.now(),
      finished: false,
      timedOut: false,
      armFinish: false,
      resultFilter: 'all',
      openExplanations: {},
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function startDifficultQuiz() {
    if (!diffList.length) return;
    const words: KotobaWord[] = diffList.map((d) => ({
      no: d.no,
      word: d.word,
      reading: d.reading,
      meaning: d.meaning,
      examples: [],
    }));
    const pool = allPoolWords.length >= 4 ? allPoolWords : words;
    const qs = buildAutoQuiz(words, pool, 25);
    setNavOpen(false);
    setExam({
      title: `Kuis Kata Sulit (${qs.length} soal)`,
      source: { kind: 'difficult' },
      questions: qs,
      answers: {},
      flags: {},
      remainingSec: 900,
      totalDurationSec: 900,
      startedAt: Date.now(),
      finished: false,
      timedOut: false,
      armFinish: false,
      resultFilter: 'all',
      openExplanations: {},
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function retryCurrentExam() {
    if (!exam) return;
    if (exam.source.kind === 'day') startDayExam(exam.source.day);
    else if (exam.source.kind === 'mix') startMixExam(exam.source.part);
    else startDifficultQuiz();
  }

  const examDayWords = useMemo(() => {
    if (!exam || !data || !exam.day) return allPoolWords;
    return data.days[String(exam.day)] || allPoolWords;
  }, [exam?.day, data, allPoolWords]);

  function finishExam(timedOut = false) {
    if (!exam || exam.finished) return;
    const unanswered = exam.questions.length - Object.keys(exam.answers).length;
    if (!timedOut && unanswered > 0 && !exam.armFinish) {
      setExam({ ...exam, armFinish: true });
      return;
    }

    const correct = exam.questions.reduce(
      (acc, q, idx) => acc + (exam.answers[idx] === q.answer ? 1 : 0),
      0
    );
    const total = exam.questions.length;
    const score = total > 0 ? Math.round((correct / total) * 100) : 0;
    const durationSec = Math.max(1, Math.round((Date.now() - exam.startedAt) / 1000));

    const openExplanations: Record<number, boolean> = {};
    const wrongItems: QuizHistoryItem['wrongItems'] = [];

    exam.questions.forEach((q, idx) => {
      const isRight = exam.answers[idx] === q.answer;
      openExplanations[idx] = !isRight;
      if (!isRight) {
        const exp = buildKotobaExplanation(q, examDayWords, allPoolWords);
        wrongItems.push({
          prompt: stripHtml(q.prompt),
          selected:
            exam.answers[idx] !== undefined
              ? stripHtml(q.choices[exam.answers[idx]] || '')
              : '(kosong)',
          correct: stripHtml(q.choices[q.answer] || ''),
          explanation: exp.shortSummary || undefined,
          translation: exp.translationText || undefined,
        });
        if (q.word && q.word.word && q.word.no) {
          onAddDifficult(datasetKey, q.day ?? exam.day ?? 1, {
            no: q.word.no,
            word: q.word.word,
            reading: q.word.reading || '',
            meaning: q.word.meaning || '',
            examples: [],
          });
        }
      }
    });

    onSaveQuizHistory({
      id: `kt-${Date.now()}`,
      date: new Date().toISOString(),
      mode: 'kotoba',
      level: data?.level || 'n2',
      dataset: datasetKey,
      title: exam.title,
      score,
      correct,
      total,
      durationSec,
      wrongItems,
    });

    setNavOpen(false);
    setExam({
      ...exam,
      finished: true,
      timedOut,
      armFinish: false,
      resultFilter: 'all',
      openExplanations,
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  finishExamRef.current = finishExam;

  function jumpToQuestion(idx: number) {
    setNavOpen(false);
    const needsFilterReset = exam?.finished && exam.resultFilter === 'wrong';
    if (needsFilterReset) {
      setExam((prev) => (prev ? { ...prev, resultFilter: 'all' } : prev));
    }
    setTimeout(
      () => {
        const el = document.getElementById(`kotoba-q-${idx}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
      needsFilterReset ? 50 : 0
    );
  }

  // Group question indices by Mondai section for maps & quick nav
  const groupedSections = useMemo(() => {
    if (!exam) return [];
    const groups: Array<{ key: string; title: string; items: number[] }> = [];
    exam.questions.forEach((q, idx) => {
      const meta = getKotobaSectionMeta(q.section, data?.level);
      const last = groups[groups.length - 1];
      if (!last || last.key !== meta.title) {
        groups.push({ key: meta.title, title: meta.title, items: [idx] });
      } else {
        last.items.push(idx);
      }
    });
    return groups;
  }, [exam?.questions, data?.level]);

  // Active Exam / Results UI
  if (exam) {
    const total = exam.questions.length;
    const answeredCount = Object.keys(exam.answers).length;
    const unansweredCount = total - answeredCount;
    const flaggedCount = Object.values(exam.flags).filter(Boolean).length;
    const correctCount = exam.questions.reduce(
      (acc, q, idx) => acc + (exam.answers[idx] === q.answer ? 1 : 0),
      0
    );
    const wrongCount = total - correctCount;
    const score = total > 0 ? Math.round((correctCount / total) * 100) : 0;

    const allExplanationsOpen =
      total > 0 && exam.questions.every((_, idx) => Boolean(exam.openExplanations[idx]));

    function toggleAllExplanations() {
      if (!exam) return;
      const nextState = !allExplanationsOpen;
      const nextMap: Record<number, boolean> = {};
      exam.questions.forEach((_, idx) => {
        if (exam.resultFilter === 'wrong' && exam.answers[idx] === exam.questions[idx].answer) {
          nextMap[idx] = Boolean(exam.openExplanations[idx]);
        } else {
          nextMap[idx] = nextState;
        }
      });
      setExam({ ...exam, openExplanations: nextMap });
    }

    let prevSectionKey = '';

    return (
      <div className="px-[14px] pt-2 pb-8 space-y-3">
        {/* Sticky Toolbar */}
        <div className="ocean-card p-3 sticky top-[calc(max(12px,env(safe-area-inset-top))+51px)] z-20 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-ink truncate">{exam.title}</div>
            <div className="flex items-center gap-1.5 shrink-0">
              {!exam.finished && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                    exam.remainingSec <= 60
                      ? 'bg-danger-soft text-danger'
                      : 'bg-primary-soft text-accent'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  {formatDuration(exam.remainingSec)}
                </span>
              )}
              <button
                type="button"
                onClick={() => setNavOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-line bg-canvas text-[11px] font-bold text-ink"
                aria-label="Buka peta nomor soal"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Peta</span>
              </button>
              {exam.finished && (
                <button
                  type="button"
                  onClick={() => {
                    setNavOpen(false);
                    setExam(null);
                  }}
                  className="text-xs font-bold text-primary px-1"
                >
                  Tutup
                </button>
              )}
            </div>
          </div>

          {!exam.finished && (
            <>
              <div className="h-1.5 rounded-full bg-subtle overflow-hidden">
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${(answeredCount / Math.max(1, total)) * 100}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted tabular-nums">
                <div className="flex items-center gap-2.5">
                  <span>
                    Terjawab {answeredCount} / {total}
                  </span>
                  {flaggedCount > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-amber-600 font-bold">
                      <Flag className="w-3 h-3 fill-current" />
                      Ditandai ({flaggedCount})
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNavOpen(false);
                    setExam(null);
                  }}
                  className="text-danger font-semibold"
                >
                  Batalkan
                </button>
              </div>
            </>
          )}
        </div>

        {/* Finished Results Dashboard */}
        {exam.finished && (
          <div className="ocean-card p-4 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wide text-accent">
                  JLPT Results Dashboard
                </div>
                <div className="text-base font-extrabold text-ink mt-0.5">
                  {exam.title}
                </div>
              </div>
              {exam.timedOut && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-danger-soft text-danger shrink-0">
                  Waktu habis
                </span>
              )}
            </div>

            {/* 6-box Summary Grid */}
            <div className="grid grid-cols-3 gap-2">
              <div className="p-2.5 rounded-xl bg-primary-soft text-center">
                <div className="text-lg font-extrabold text-ink tabular-nums">
                  {correctCount}/{total}
                </div>
                <div className="text-[10px] font-semibold text-muted">Skor</div>
              </div>
              <div className="p-2.5 rounded-xl bg-primary-soft text-center">
                <div className="text-lg font-extrabold text-ink tabular-nums">
                  {score}%
                </div>
                <div className="text-[10px] font-semibold text-muted">Persentase</div>
              </div>
              <div className="p-2.5 rounded-xl bg-subtle text-center">
                <div className="text-lg font-extrabold text-ink tabular-nums">
                  {unansweredCount}
                </div>
                <div className="text-[10px] font-semibold text-muted">Belum dijawab</div>
              </div>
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
                  {answeredCount}
                </div>
                <div className="text-[10px] font-semibold text-muted">Terjawab</div>
              </div>
            </div>

            {/* Question Number Map per Mondai */}
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-ink">Peta Nomor Soal</span>
                <span className="text-[10px] text-muted">
                  Hijau: Benar · Merah: Salah · Kuning: Kosong
                </span>
              </div>
              {groupedSections.map((group) => (
                <div key={group.key} className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-muted">{group.title}</div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {group.items.map((idx) => {
                      const picked = exam.answers[idx];
                      const isUnanswered = picked === undefined;
                      const isRight = picked === exam.questions[idx].answer;
                      const flagged = Boolean(exam.flags[idx]);
                      const btnCls = isUnanswered
                        ? 'bg-amber-500/15 border-amber-500/60 text-amber-600'
                        : isRight
                          ? 'bg-success-soft border-success text-success'
                          : 'bg-danger-soft border-danger text-danger';
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => jumpToQuestion(idx)}
                          className={`relative h-8 rounded-lg border text-xs font-bold tabular-nums ${btnCls}`}
                        >
                          {idx + 1}
                          {flagged && (
                            <span
                              className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 border border-surface"
                              aria-label="Ditandai"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Result Controls */}
            <div className="flex flex-wrap gap-2 pt-1">
              <div className="inline-flex p-0.5 rounded-xl bg-canvas border border-line">
                <button
                  type="button"
                  onClick={() => setExam({ ...exam, resultFilter: 'all' })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                    exam.resultFilter === 'all' ? 'bg-primary text-white' : 'text-muted'
                  }`}
                >
                  Semua ({total})
                </button>
                <button
                  type="button"
                  onClick={() => setExam({ ...exam, resultFilter: 'wrong' })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                    exam.resultFilter === 'wrong' ? 'bg-danger text-white' : 'text-muted'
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
                onClick={retryCurrentExam}
                className="py-2.5 rounded-xl bg-primary text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Ulangi Simulasi</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNavOpen(false);
                  setExam(null);
                }}
                className="py-2.5 rounded-xl bg-navy text-navy-text text-xs font-bold"
              >
                Kembali
              </button>
            </div>
            <div className="text-[11px] text-muted text-center">
              Nilai otomatis tersimpan ke Riwayat Skor.
            </div>
          </div>
        )}

        {/* Question Cards */}
        <div className="space-y-3">
          {exam.questions.map((q, idx) => {
            const chosen = exam.answers[idx];
            const isUnanswered = chosen === undefined;
            const isRight = chosen === q.answer;
            const flagged = Boolean(exam.flags[idx]);

            if (exam.finished && exam.resultFilter === 'wrong' && isRight) {
              return null;
            }

            const meta = getKotobaSectionMeta(q.section, data?.level);
            const showSectionHeader = meta.title !== prevSectionKey;
            prevSectionKey = meta.title;

            const explanation = exam.finished
              ? buildKotobaExplanation(q, examDayWords, allPoolWords)
              : null;
            const expOpen = Boolean(exam.openExplanations[idx]);

            const cardBorderCls = exam.finished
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
                {showSectionHeader && (
                  <div className="px-3.5 py-2.5 rounded-2xl bg-subtle border border-line">
                    <div className="text-xs font-extrabold text-ink">{meta.title}</div>
                    {meta.instruction && (
                      <div className="text-[11px] text-muted leading-snug mt-0.5">
                        {meta.instruction}
                      </div>
                    )}
                  </div>
                )}

                <article
                  id={`kotoba-q-${idx}`}
                  className={`ocean-card p-3.5 space-y-2.5 scroll-mt-[156px] ${cardBorderCls}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <span className="inline-flex items-center justify-center min-w-[26px] h-[26px] px-1.5 rounded-lg bg-primary-soft text-accent text-xs font-extrabold tabular-nums shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <div
                        className="text-sm font-semibold text-ink leading-relaxed [&_u]:decoration-primary [&_u]:decoration-2 [&_u]:underline-offset-2 min-w-0"
                        dangerouslySetInnerHTML={{ __html: q.prompt }}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={exam.finished}
                      onClick={() =>
                        setExam({
                          ...exam,
                          flags: { ...exam.flags, [idx]: !flagged },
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
                  </div>

                  <div className="grid grid-cols-1 gap-1.5">
                    {q.choices.map((c, ci) => {
                      const isPicked = chosen === ci;
                      const isCorrectChoice = ci === q.answer;
                      const letter = String.fromCharCode(65 + ci);
                      let cls = 'bg-canvas border-line text-ink';
                      let radioCls = 'border-muted/60 bg-transparent';

                      if (exam.finished) {
                        if (isCorrectChoice) {
                          cls = 'bg-success-soft border-success text-success font-bold';
                          radioCls = isPicked
                            ? 'border-success bg-success'
                            : 'border-success bg-transparent';
                        } else if (isPicked) {
                          cls = 'bg-danger-soft border-danger text-danger font-semibold';
                          radioCls = 'border-danger bg-danger';
                        }
                      } else if (isPicked) {
                        cls = 'bg-primary-soft border-primary text-ink font-bold';
                        radioCls = 'border-primary bg-primary';
                      }

                      return (
                        <button
                          key={ci}
                          type="button"
                          disabled={exam.finished}
                          onClick={() =>
                            setExam({
                              ...exam,
                              armFinish: false,
                              answers: { ...exam.answers, [idx]: ci },
                            })
                          }
                          className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs leading-relaxed flex items-start gap-2.5 transition ${cls}`}
                        >
                          <span
                            className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 mt-0.5 transition ${radioCls}`}
                          />
                          <span className="min-w-0 flex-1">
                            <b className="mr-1.5">{letter}.</b>
                            <span
                              className="[&_u]:decoration-2 [&_u]:underline-offset-2 [&_u]:decoration-current"
                              dangerouslySetInnerHTML={{
                                __html: formatChoiceMarkup(q, c),
                              }}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {exam.finished && explanation && (
                    <div className="space-y-2 pt-1">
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
                        <span className="text-muted">
                          Kunci: {String.fromCharCode(65 + q.answer)}
                        </span>
                      </div>

                      <div className="rounded-xl border border-line bg-subtle/60 overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            setExam({
                              ...exam,
                              openExplanations: {
                                ...exam.openExplanations,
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
                          <div className="px-3 pb-3 pt-1.5 border-t border-line/70 space-y-2.5 text-xs text-[var(--ink-body)] leading-relaxed exam-rich">
                            <div>
                              <div className="font-bold text-ink mb-0.5">
                                ✅ Jawaban Benar
                              </div>
                              <div
                                dangerouslySetInnerHTML={{ __html: explanation.answerHtml }}
                              />
                              {explanation.detailNote && (
                                <div className="mt-1 text-muted">{explanation.detailNote}</div>
                              )}
                            </div>

                            {explanation.translationText && (
                              <div>
                                <div className="font-bold text-ink mb-0.5">
                                  📝 Terjemahan Soal
                                </div>
                                <div>“{explanation.translationText}”</div>
                              </div>
                            )}

                            {explanation.wrongItems.length > 0 && (
                              <div>
                                <div className="font-bold text-ink mb-0.5">
                                  ❌ Alasan Pilihan Lain Salah
                                </div>
                                <div className="space-y-1.5">
                                  {explanation.wrongItems.map((wi) => (
                                    <div key={wi.letter}>
                                      <b>{wi.letter}.</b> {wi.text}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {explanation.tipsText && (
                              <div>
                                <div className="font-bold text-ink mb-0.5">
                                  💡 Tips Mengerjakan
                                </div>
                                <div>{explanation.tipsText}</div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              </div>
            );
          })}

          {exam.finished && exam.resultFilter === 'wrong' && wrongCount === 0 && (
            <div className="ocean-card py-10 px-4 text-center space-y-1">
              <div className="text-sm font-bold text-success">Sempurna!</div>
              <p className="text-xs text-muted">
                Tidak ada soal salah atau kosong pada simulasi ini.
              </p>
            </div>
          )}
        </div>

        {/* Footer Submit / Back */}
        {!exam.finished ? (
          <button
            type="button"
            onClick={() => finishExam(false)}
            className={`w-full py-3.5 rounded-2xl text-sm font-bold transition ${
              exam.armFinish && unansweredCount > 0
                ? 'bg-amber-500 text-white'
                : 'bg-primary text-white'
            }`}
          >
            {exam.armFinish && unansweredCount > 0
              ? `Masih ${unansweredCount} soal belum dijawab · Ketuk lagi untuk selesai`
              : 'Selesai & Nilai Simulasi'}
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={retryCurrentExam}
              className="py-3 rounded-2xl bg-primary text-white text-sm font-bold"
            >
              Ulangi Simulasi
            </button>
            <button
              type="button"
              onClick={() => {
                setNavOpen(false);
                setExam(null);
              }}
              className="py-3 rounded-2xl bg-navy text-navy-text text-sm font-bold"
            >
              Kembali ke Menu
            </button>
          </div>
        )}

        {/* Jump-to-Question Quick Nav Sheet */}
        {navOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center"
            onClick={() => setNavOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Peta nomor soal"
          >
            <div
              className="w-full max-w-lg max-h-[82vh] bg-surface rounded-t-3xl border-t border-line flex flex-col overflow-hidden animate-slide-up safe-bottom"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-line flex items-center justify-between">
                <div>
                  <div className="text-sm font-bold text-ink">Navigasi Nomor Soal</div>
                  <div className="text-[11px] text-muted">
                    {exam.finished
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
                {groupedSections.map((group) => (
                  <div key={group.key} className="space-y-1.5">
                    <div className="text-[11px] font-bold text-muted">{group.title}</div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {group.items.map((idx) => {
                        const picked = exam.answers[idx];
                        const isUnanswered = picked === undefined;
                        const isRight = picked === exam.questions[idx].answer;
                        const flagged = Boolean(exam.flags[idx]);
                        let cls = 'bg-canvas border-line text-muted';
                        if (exam.finished) {
                          cls = isUnanswered
                            ? 'bg-amber-500/15 border-amber-500/60 text-amber-600'
                            : isRight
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

  return (
    <div className="px-[14px] pt-3 pb-6 space-y-3.5">
      {/* Segmented Pill Sub Tabs */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-subtle border border-line">
        {(
          [
            ['ujian', 'Ujian'],
            ['sulit', `Sulit (${diffList.length})`],
            ['riwayat', `Riwayat (${quizHistory.length})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSubTab(k)}
            className={`py-2 rounded-full text-xs whitespace-nowrap transition ${
              subTab === k
                ? 'bg-surface text-ink font-bold shadow-sm'
                : 'text-muted font-semibold hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Sub-tab 1: Ujian / Latihan (Modern Dribbble Hub, Zero Native <select>) */}
      {subTab === 'ujian' && (() => {
        const selectedPkg =
          packageList.find((p) => p.dayNum === selectedDay) || packageList[0] || null;
        const officialCount = packageList.filter((p) => p.hasManual).length;
        const autoCount = packageList.length - officialCount;
        const doneCount = packageList.filter((p) => p.bestScore !== null).length;
        const hasBothTypes = officialCount > 0 && autoCount > 0;

        const visiblePackages = packageList.filter((p) => {
          if (pkgFilter === 'official') return p.hasManual;
          if (pkgFilter === 'auto') return !p.hasManual;
          if (pkgFilter === 'todo') return p.bestScore === null;
          return true;
        });

        return (
          <div className="space-y-3.5">
            {/* 1. Featured Selected Package Hero Card */}
            {selectedPkg && (
              <section className="rounded-[22px] p-4 border bg-[var(--hero-bg)] border-[var(--hero-border)] text-[var(--hero-ink)] shadow-sm space-y-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--hero-accent)]">
                      Simulasi {getDatasetLabel(datasetKey)}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--hero-chip-bg)] text-[10px] font-bold">
                      {selectedPkg.hasManual ? 'Ujian Resmi' : 'Latihan Otomatis'}
                    </span>
                  </div>
                  {selectedPkg.bestScore !== null && (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10.5px] font-extrabold tabular-nums">
                      Terbaik {selectedPkg.bestScore}%
                    </span>
                  )}
                </div>

                <div>
                  <div className="text-[22px] font-extrabold leading-tight tracking-[-0.02em]">
                    {selectedPkg.label}
                  </div>
                  <p className="text-[11.5px] text-[var(--hero-muted)] mt-1 tabular-nums">
                    {selectedPkg.qCount} soal · {selectedPkg.durationMin} menit ·{' '}
                    {selectedPkg.hasManual ? 'Format ujian JLPT resmi' : 'Soal acak otomatis'}
                  </p>
                </div>

                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <button
                    type="button"
                    onClick={() => startDayExam(selectedPkg.dayNum)}
                    className="py-2.5 px-4 rounded-full bg-[var(--hero-cta-bg)] text-[var(--hero-cta-ink)] text-xs font-extrabold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Mulai Simulasi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="py-2.5 px-3.5 rounded-full bg-[var(--hero-chip-bg)] text-[var(--hero-ink)] text-xs font-bold flex items-center justify-center gap-1.5 active:opacity-80 transition"
                  >
                    <List className="w-3.5 h-3.5" />
                    <span>Daftar Paket</span>
                  </button>
                </div>
              </section>
            )}

            {/* 2. Filterable 5-Column Package Grid */}
            <section className="ocean-card p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[13px] font-extrabold text-ink">
                  Pilih Paket per {data?.dayLabel || 'Hari'}
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-subtle text-[10.5px] font-bold text-muted tabular-nums shrink-0">
                  {doneCount}/{packageList.length} selesai
                </span>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    ['all', `Semua (${packageList.length})`],
                    ...(hasBothTypes ? [['official', `Resmi (${officialCount})`] as const] : []),
                    ...(hasBothTypes ? [['auto', `Auto (${autoCount})`] as const] : []),
                    ['todo', 'Belum'],
                  ] as Array<['all' | 'official' | 'auto' | 'todo', string]>
                ).map(([fid, label]) => {
                  const active = pkgFilter === fid;
                  return (
                    <button
                      key={fid}
                      type="button"
                      onClick={() => setPkgFilter(fid)}
                      className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold whitespace-nowrap border transition shrink-0 ${
                        active
                          ? 'bg-navy text-navy-text border-navy'
                          : 'bg-surface text-muted border-line'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {visiblePackages.length > 0 ? (
                <div className="grid grid-cols-5 gap-1.5">
                  {visiblePackages.map((pkg) => {
                    const isSelected = selectedPkg?.dayNum === pkg.dayNum;
                    const isDone = pkg.bestScore !== null;
                    return (
                      <button
                        key={pkg.dayNum}
                        type="button"
                        onClick={() => setSelectedDay(pkg.dayNum)}
                        aria-label={`${pkg.label}, ${pkg.hasManual ? 'Ujian Resmi' : 'Latihan Otomatis'}${isDone ? `, skor terbaik ${pkg.bestScore}%` : ''}`}
                        aria-pressed={isSelected}
                        className={`py-2 px-1 rounded-[14px] border flex flex-col items-center justify-center gap-0.5 transition active:scale-95 min-w-0 ${
                          isSelected
                            ? 'bg-navy text-navy-text border-navy shadow-sm'
                            : isDone
                              ? 'bg-success-soft border-success text-ink'
                              : 'bg-surface border-line text-ink active:bg-subtle'
                        }`}
                      >
                        <span className="text-[13px] font-extrabold tabular-nums leading-tight">
                          {pkg.displayNum}
                        </span>
                        <span
                          className={`text-[8.5px] font-bold leading-none tabular-nums ${
                            isSelected
                              ? 'opacity-85'
                              : isDone
                                ? 'text-success'
                                : pkg.hasManual
                                  ? 'text-accent'
                                  : 'text-muted'
                          }`}
                        >
                          {isDone ? `${pkg.bestScore}%` : pkg.hasManual ? 'Resmi' : 'Auto'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="py-6 text-center text-xs text-muted bg-subtle rounded-2xl">
                  Semua paket pada filter ini sudah selesai!
                </div>
              )}

              <div className="pt-1 border-t border-line flex items-center justify-between gap-2 text-[10.5px] text-muted">
                <span>
                  {hasBothTypes
                    ? 'Resmi 32 soal · Auto 20 soal'
                    : `${selectedPkg?.qCount || 20} soal / paket`}
                </span>
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="font-bold text-accent inline-flex items-center gap-0.5 shrink-0"
                >
                  <span>Lihat daftar lengkap</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </section>

            {/* 3. Simulasi Gabungan (Mix) Modern Bento Cards */}
            {data && Object.keys(data.mixQuizzes).length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between px-0.5">
                  <h3 className="text-[13px] font-extrabold text-ink">Simulasi Gabungan</h3>
                  <span className="text-[11px] text-muted">Ujian campuran lintas hari</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {Object.keys(data.mixQuizzes).map((part) => {
                    const best = bestScoreByMix[part];
                    return (
                      <button
                        key={part}
                        type="button"
                        onClick={() => startMixExam(part)}
                        className="ocean-card p-3.5 text-left space-y-2.5 active:scale-[0.98] transition flex flex-col justify-between"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="w-8 h-8 rounded-xl bg-primary-soft text-accent flex items-center justify-center shrink-0">
                            <Layers className="w-4 h-4" />
                          </span>
                          {best !== undefined && (
                            <span className="px-2 py-0.5 rounded-full bg-success-soft text-success text-[10px] font-extrabold tabular-nums">
                              {best}%
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="text-sm font-extrabold text-ink">Part {part}</div>
                          <div className="text-[11px] text-muted tabular-nums mt-0.5">
                            {data.mixQuizzes[part].length} soal · {manualDurationMin} mnt
                          </div>
                        </div>
                        <span className="w-full py-1.5 rounded-full bg-subtle text-ink text-[11px] font-bold flex items-center justify-center gap-1">
                          <span>Mulai</span>
                          <ArrowRight className="w-3 h-3" />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        );
      })()}

      {/* Sub-tab 2: Kata Sulit */}
      {subTab === 'sulit' && (
        <div className="space-y-3">
          {diffList.length === 0 ? (
            <div className="ocean-card py-12 px-4 text-center space-y-2">
              <AlertCircle className="w-8 h-8 text-muted mx-auto opacity-60" />
              <div className="text-sm font-bold text-ink">Belum Ada Kata Sulit</div>
              <p className="text-xs text-muted">
                Kata yang kamu tekan “Ulangi (Sulit)” di Flashcard atau salah dijawab di Simulasi akan otomatis masuk ke sini.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onLaunchDifficultFlashcard}
                  className="py-2.5 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
                >
                  <Layers className="w-4 h-4" />
                  <span>Flashcard Semua</span>
                </button>
                <button
                  type="button"
                  onClick={startDifficultQuiz}
                  className="py-2.5 rounded-full bg-navy text-navy-text text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Kuis Kata Sulit</span>
                </button>
              </div>
              <div className="space-y-2">
                {diffList.map((item) => (
                  <div
                    key={item.key}
                    onClick={() => onOpenWordFromDifficult(item)}
                    className="ocean-card p-3 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-danger-soft text-danger">
                          {getDatasetLabel(item.dataset)} · {formatDayName(item.dataset, item.day)}
                        </span>
                        <span className="text-[10px] text-muted">{item.count}x ditandai</span>
                      </div>
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-base font-bold text-ink">{item.word}</span>
                        <span className="text-xs font-semibold text-accent">{item.reading}</span>
                      </div>
                      <div className="text-xs text-muted truncate">{item.meaning}</div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        speakJapanese(item.word, ttsRate);
                      }}
                      className="w-8 h-8 rounded-full bg-primary-soft text-accent border border-line flex items-center justify-center shrink-0"
                      aria-label={`Dengar ${item.word}`}
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveDifficult(item.key);
                      }}
                      className="w-8 h-8 rounded-full bg-canvas text-muted border border-line flex items-center justify-center shrink-0"
                      aria-label="Hapus dari kata sulit"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Sub-tab 3: Riwayat Skor */}
      {subTab === 'riwayat' && (
        <div className="space-y-2.5">
          {quizHistory.length === 0 ? (
            <div className="ocean-card py-12 px-4 text-center space-y-2">
              <History className="w-8 h-8 text-muted mx-auto opacity-60" />
              <div className="text-sm font-bold text-ink">Belum Ada Riwayat Skor</div>
              <p className="text-xs text-muted">
                Nilai dari setiap Simulasi Kotoba &amp; Kuis Bunpou akan otomatis tersimpan di sini.
              </p>
            </div>
          ) : (
            quizHistory.map((h) => {
              const expanded = expandedHistId === h.id;
              return (
                <div key={h.id} className="ocean-card overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setExpandedHistId(expanded ? null : h.id)}
                    className="w-full p-3.5 flex items-center justify-between gap-3 text-left"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-ink truncate">{h.title}</div>
                      <div className="text-[11px] text-muted mt-0.5">
                        {formatDateShort(h.date)} · {h.correct}/{h.total} benar ·{' '}
                        {formatDuration(h.durationSec)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-sm font-extrabold tabular-nums px-2.5 py-1 rounded-full ${
                          h.score >= 70
                            ? 'bg-success-soft text-success'
                            : 'bg-danger-soft text-danger'
                        }`}
                      >
                        {h.score}%
                      </span>
                      {h.wrongItems.length > 0 &&
                        (expanded ? (
                          <ChevronUp className="w-4 h-4 text-muted" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-muted" />
                        ))}
                    </div>
                  </button>
                  {expanded && h.wrongItems.length > 0 && (
                    <div className="px-3.5 pb-3.5 pt-2 border-t border-line space-y-2 bg-subtle">
                      <div className="text-[11px] font-bold text-danger">
                        Pembahasan Soal Salah ({h.wrongItems.length})
                      </div>
                      {h.wrongItems.map((wi, idx) => (
                        <div
                          key={idx}
                          className="p-2.5 rounded-xl bg-surface border border-line text-xs space-y-1"
                        >
                          <div className="font-semibold text-ink">{wi.prompt}</div>
                          <div className="text-danger">Jawabanmu: {wi.selected}</div>
                          <div className="text-success font-semibold">Benar: {wi.correct}</div>
                          {wi.explanation && <div className="text-muted">{wi.explanation}</div>}
                          {wi.translation && (
                            <div className="text-muted italic">{wi.translation}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Custom Bottom Sheet Package Picker (Replaces Native Android <select>) */}
      {pickerOpen && (() => {
        const officialCount = packageList.filter((p) => p.hasManual).length;
        const autoCount = packageList.length - officialCount;
        const doneCount = packageList.filter((p) => p.bestScore !== null).length;
        const hasBothTypes = officialCount > 0 && autoCount > 0;
        const filtered = packageList.filter((p) => {
          if (sheetFilter === 'official') return p.hasManual;
          if (sheetFilter === 'auto') return !p.hasManual;
          if (sheetFilter === 'done') return p.bestScore !== null;
          return true;
        });

        return (
          <div
            className="fixed inset-0 z-50 bg-black/50 flex items-end justify-center"
            onClick={() => setPickerOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Pilih paket simulasi"
          >
            <div
              className="w-full max-w-lg max-h-[82vh] bg-surface rounded-t-3xl border-t border-line flex flex-col overflow-hidden safe-bottom"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="pt-2.5 flex justify-center">
                <div className="w-10 h-1 rounded-full bg-line" />
              </div>

              <div className="px-4 pt-2 pb-3 border-b border-line flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-ink truncate">
                    Pilih Paket Simulasi · {getDatasetLabel(datasetKey)}
                  </div>
                  <div className="text-[11px] text-muted tabular-nums">
                    {packageList.length} paket tersedia · {doneCount} sudah dikerjakan
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  aria-label="Tutup daftar paket"
                  className="w-8 h-8 rounded-full border border-line bg-subtle flex items-center justify-center text-ink shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-4 py-2.5 border-b border-line flex items-center gap-1.5 overflow-x-auto">
                {(
                  [
                    ['all', `Semua (${packageList.length})`],
                    ...(hasBothTypes ? [['official', `Resmi (${officialCount})`] as const] : []),
                    ...(hasBothTypes ? [['auto', `Otomatis (${autoCount})`] as const] : []),
                    ['done', `Selesai (${doneCount})`],
                  ] as Array<['all' | 'official' | 'auto' | 'done', string]>
                ).map(([fid, label]) => {
                  const active = sheetFilter === fid;
                  return (
                    <button
                      key={fid}
                      type="button"
                      onClick={() => setSheetFilter(fid)}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap border transition shrink-0 ${
                        active
                          ? 'bg-navy text-navy-text border-navy'
                          : 'bg-surface text-muted border-line'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="p-4 overflow-y-auto space-y-2">
                {filtered.map((pkg) => {
                  const isSelected = pkg.dayNum === selectedDay;
                  return (
                    <button
                      key={pkg.dayNum}
                      type="button"
                      onClick={() => {
                        setSelectedDay(pkg.dayNum);
                        setPickerOpen(false);
                      }}
                      className={`w-full p-3 rounded-[16px] border text-left flex items-center justify-between gap-2.5 transition active:scale-[0.99] ${
                        isSelected
                          ? 'bg-primary-soft border-primary'
                          : 'bg-subtle border-line'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-xl text-xs font-extrabold tabular-nums flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-navy text-navy-text'
                              : pkg.bestScore !== null
                                ? 'bg-success-soft text-success'
                                : 'bg-surface border border-line text-ink'
                          }`}
                        >
                          {pkg.shortBadge}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[13px] font-extrabold text-ink">
                              {pkg.label}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold ${
                                pkg.hasManual
                                  ? 'bg-primary-soft text-accent'
                                  : 'bg-surface text-muted border border-line'
                              }`}
                            >
                              {pkg.hasManual ? 'Ujian Resmi' : 'Otomatis'}
                            </span>
                          </div>
                          <div className="text-[11px] text-muted tabular-nums mt-0.5">
                            {pkg.qCount} soal · {pkg.durationMin} menit
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {pkg.bestScore !== null && (
                          <span className="px-2 py-0.5 rounded-full bg-success-soft text-success text-[10.5px] font-extrabold tabular-nums">
                            {pkg.bestScore}%
                          </span>
                        )}
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center border ${
                            isSelected
                              ? 'bg-primary border-primary text-white'
                              : 'bg-surface border-line text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                      </div>
                    </button>
                  );
                })}
                {filtered.length === 0 && (
                  <div className="py-8 text-center text-xs text-muted">
                    Belum ada paket pada filter ini.
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
