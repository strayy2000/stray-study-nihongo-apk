import { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Play,
  AlertCircle,
  History,
  Volume2,
  Trash2,
  Layers,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type {
  DatasetKey,
  DifficultWord,
  KotobaDataset,
  KotobaWord,
  QuizHistoryItem,
  QuizQuestion,
} from '../types';
import { buildAutoQuiz } from '../services/quizEngine';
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
  onSaveQuizHistory: (item: QuizHistoryItem) => void;
  onAddDifficult: (dataset: DatasetKey, day: number, word: KotobaWord) => void;
  onRemoveDifficult: (key: string) => void;
  onLaunchDifficultFlashcard: () => void;
  onOpenWordFromDifficult: (item: DifficultWord) => void;
}

export function SimulasiView({
  datasetKey,
  data,
  difficultWords,
  quizHistory,
  ttsRate,
  initialSubTab = 'ujian',
  onSaveQuizHistory,
  onAddDifficult,
  onRemoveDifficult,
  onLaunchDifficultFlashcard,
  onOpenWordFromDifficult,
}: SimulasiViewProps) {
  const [subTab, setSubTab] = useState<'ujian' | 'sulit' | 'riwayat'>(initialSubTab);
  const [selectedDay, setSelectedDay] = useState(1);
  const [expandedHistId, setExpandedHistId] = useState<string | null>(null);

  // Active exam state
  const [exam, setExam] = useState<{
    title: string;
    day?: number;
    questions: QuizQuestion[];
    answers: Record<number, number>;
    remainingSec: number;
    startedAt: number;
    finished: boolean;
  } | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (!exam || exam.finished) return;
    const id = setInterval(() => {
      setExam((prev) => {
        if (!prev || prev.finished) return prev;
        if (prev.remainingSec <= 1) {
          return prev;
        }
        return { ...prev, remainingSec: prev.remainingSec - 1 };
      });
    }, 1000);
    return () => clearInterval(id);
  }, [exam?.finished, Boolean(exam)]);

  const dayKeys = useMemo(
    () => (data ? Object.keys(data.days).sort((a, b) => Number(a) - Number(b)) : []),
    [data]
  );

  const allPoolWords = useMemo(
    () => (data ? Object.values(data.days).flat() : []),
    [data]
  );

  const diffList = useMemo(
    () =>
      Object.values(difficultWords).sort((a, b) => b.updatedAt - a.updatedAt),
    [difficultWords]
  );

  function startDayExam(dayNum: number) {
    if (!data) return;
    const manual = data.quizzes[String(dayNum)];
    const dayLabel = `${data.dayLabel} ${dayNum + data.dayOffset}`;
    if (manual && manual.length > 0) {
      setExam({
        title: `Simulasi ${getDatasetLabel(datasetKey)} · ${dayLabel}`,
        day: dayNum,
        questions: manual,
        answers: {},
        remainingSec: 1800,
        startedAt: Date.now(),
        finished: false,
      });
    } else {
      const words = data.days[String(dayNum)] || [];
      const autoQs = buildAutoQuiz(words, allPoolWords, 20, dayNum);
      if (!autoQs.length) return;
      setExam({
        title: `Latihan Otomatis ${getDatasetLabel(datasetKey)} · ${dayLabel}`,
        day: dayNum,
        questions: autoQs,
        answers: {},
        remainingSec: 900,
        startedAt: Date.now(),
        finished: false,
      });
    }
  }

  function startMixExam(part: string) {
    if (!data || !data.mixQuizzes[part]) return;
    setExam({
      title: `Simulasi Gabungan ${getDatasetLabel(datasetKey)} · Part ${part}`,
      questions: data.mixQuizzes[part],
      answers: {},
      remainingSec: 1800,
      startedAt: Date.now(),
      finished: false,
    });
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
    setExam({
      title: `Kuis Kata Sulit (${qs.length} soal)`,
      questions: qs,
      answers: {},
      remainingSec: 900,
      startedAt: Date.now(),
      finished: false,
    });
  }

  function finishExam() {
    if (!exam) return;
    const correct = exam.questions.reduce(
      (acc, q, idx) => acc + (exam.answers[idx] === q.answer ? 1 : 0),
      0
    );
    const total = exam.questions.length;
    const score = total > 0 ? Math.round((correct / total) * 100) : 0;
    const durationSec = Math.max(1, Math.round((Date.now() - exam.startedAt) / 1000));

    const wrongItems: QuizHistoryItem['wrongItems'] = [];
    exam.questions.forEach((q, idx) => {
      if (exam.answers[idx] !== q.answer) {
        wrongItems.push({
          prompt: stripHtml(q.prompt),
          selected:
            exam.answers[idx] !== undefined
              ? stripHtml(q.choices[exam.answers[idx]] || '')
              : '(kosong)',
          correct: stripHtml(q.choices[q.answer] || ''),
          explanation: q.explanation ? stripHtml(q.explanation) : undefined,
          translation: q.translation,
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

    setExam({ ...exam, finished: true });
  }

  // Active Exam UI
  if (exam) {
    const answeredCount = Object.keys(exam.answers).length;
    const correctCount = exam.questions.reduce(
      (acc, q, idx) => acc + (exam.answers[idx] === q.answer ? 1 : 0),
      0
    );
    const score = exam.questions.length
      ? Math.round((correctCount / exam.questions.length) * 100)
      : 0;

    return (
      <div className="px-[14px] pt-2 pb-6 space-y-3">
        <div className="ocean-card p-3.5 sticky top-0 z-10 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-ink truncate">{exam.title}</div>
            {!exam.finished ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-soft text-accent text-xs font-bold tabular-nums shrink-0">
                <Clock className="w-3.5 h-3.5" />
                {formatDuration(exam.remainingSec)}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setExam(null)}
                className="text-xs font-bold text-primary shrink-0"
              >
                Tutup
              </button>
            )}
          </div>
          {!exam.finished ? (
            <>
              <div className="h-1.5 rounded-full bg-subtle overflow-hidden">
                <div
                  className="h-full bg-primary transition-all"
                  style={{
                    width: `${(answeredCount / Math.max(1, exam.questions.length)) * 100}%`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted tabular-nums">
                <span>
                  Terjawab {answeredCount} / {exam.questions.length}
                </span>
                <button
                  type="button"
                  onClick={() => setExam(null)}
                  className="text-danger font-semibold"
                >
                  Batalkan
                </button>
              </div>
            </>
          ) : (
            <div className="p-3 rounded-xl bg-primary-soft flex items-center justify-between">
              <div>
                <div className="text-xs text-muted">Hasil Akhir</div>
                <div className="text-2xl font-extrabold text-ink tabular-nums">
                  {score}%
                </div>
              </div>
              <div className="text-right text-xs font-bold text-ink">
                {correctCount} / {exam.questions.length} Benar
                <div className="text-[11px] text-muted font-normal">
                  Tersimpan ke Riwayat Skor
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="space-y-3">
          {exam.questions.map((q, idx) => {
            const chosen = exam.answers[idx];
            return (
              <div key={idx} className="ocean-card p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-[11px] font-bold text-muted">
                  <span>Soal {idx + 1}</span>
                  {q.section && <span>{q.section}</span>}
                </div>
                <div
                  className="text-sm font-semibold text-ink leading-relaxed [&_u]:decoration-primary [&_u]:decoration-2"
                  dangerouslySetInnerHTML={{ __html: q.prompt }}
                />
                <div className="grid grid-cols-1 gap-1.5">
                  {q.choices.map((c, ci) => {
                    const isPicked = chosen === ci;
                    const isRight = ci === q.answer;
                    let cls = 'bg-canvas border-line text-ink';
                    if (exam.finished) {
                      if (isRight) cls = 'bg-success-soft border-success text-success font-bold';
                      else if (isPicked) cls = 'bg-danger-soft border-danger text-danger';
                    } else if (isPicked) {
                      cls = 'bg-primary-soft border-primary text-ink font-bold';
                    }
                    return (
                      <button
                        key={ci}
                        type="button"
                        disabled={exam.finished}
                        onClick={() =>
                          setExam({ ...exam, answers: { ...exam.answers, [idx]: ci } })
                        }
                        className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs transition ${cls}`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
                {exam.finished && (q.explanation || q.translation) && (
                  <div className="p-2.5 rounded-xl bg-subtle text-xs text-[var(--ink-body)] space-y-1">
                    {q.explanation && <div>{stripHtml(q.explanation)}</div>}
                    {q.translation && <div className="text-muted italic">{q.translation}</div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {!exam.finished ? (
          <button
            type="button"
            onClick={finishExam}
            className="w-full py-3.5 rounded-2xl bg-primary text-white text-sm font-bold"
          >
            Selesai &amp; Nilai Simulasi
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setExam(null)}
            className="w-full py-3.5 rounded-2xl bg-navy text-navy-text text-sm font-bold"
          >
            Kembali ke Menu Simulasi
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="px-[14px] pt-2 pb-6 space-y-3.5">
      {/* Sub Tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-surface border border-line">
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
            className={`py-2 rounded-xl text-xs font-bold transition ${
              subTab === k ? 'bg-primary text-white' : 'text-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Sub-tab 1: Ujian / Latihan */}
      {subTab === 'ujian' && (
        <div className="space-y-3.5">
          <div className="ocean-card p-4 space-y-3">
            <div className="text-sm font-bold text-ink">
              Simulasi per {data?.dayLabel || 'Hari'} ({getDatasetLabel(datasetKey)})
            </div>
            <select
              value={selectedDay}
              onChange={(e) => setSelectedDay(Number(e.target.value))}
              className="w-full px-3 py-2.5 rounded-xl bg-canvas border border-line text-sm font-bold text-ink"
            >
              {dayKeys.map((dk) => {
                const dn = Number(dk);
                const hasManual = Boolean(data?.quizzes[dk]?.length);
                return (
                  <option key={dk} value={dn}>
                    {data?.dayLabel || 'Hari'} {dn + (data?.dayOffset || 0)} —{' '}
                    {hasManual ? `Ujian Resmi (${data?.quizzes[dk].length} soal)` : 'Latihan Otomatis (20 soal)'}
                  </option>
                );
              })}
            </select>
            <button
              type="button"
              onClick={() => startDayExam(selectedDay)}
              className="w-full py-3 rounded-2xl bg-primary text-white text-sm font-bold flex items-center justify-center gap-2"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Mulai Simulasi</span>
            </button>
          </div>

          {data && Object.keys(data.mixQuizzes).length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-ink">Simulasi Gabungan</h3>
              <div className="grid grid-cols-2 gap-2.5">
                {Object.keys(data.mixQuizzes).map((part) => (
                  <button
                    key={part}
                    type="button"
                    onClick={() => startMixExam(part)}
                    className="ocean-card p-3.5 text-left space-y-2 active:scale-[0.98] transition"
                  >
                    <div className="text-sm font-bold text-ink">Part {part}</div>
                    <div className="text-xs text-muted">
                      {data.mixQuizzes[part].length} soal · 30 mnt
                    </div>
                    <span className="inline-block text-[11px] font-bold px-2.5 py-1 rounded-full bg-primary-soft text-accent">
                      Mulai
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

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
                  className="py-2.5 rounded-2xl bg-primary text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Layers className="w-4 h-4" />
                  <span>Flashcard Semua</span>
                </button>
                <button
                  type="button"
                  onClick={startDifficultQuiz}
                  className="py-2.5 rounded-2xl bg-navy text-navy-text text-xs font-bold flex items-center justify-center gap-1.5"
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
                        {formatDateShort(h.date)} · {h.correct}/{h.total} benar · {formatDuration(h.durationSec)}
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
                    <div className="px-3.5 pb-3.5 pt-2 border-t border-line space-y-2 bg-canvas/50">
                      <div className="text-[11px] font-bold text-danger">
                        Pembahasan Soal Salah ({h.wrongItems.length})
                      </div>
                      {h.wrongItems.map((wi, idx) => (
                        <div key={idx} className="p-2.5 rounded-xl bg-surface border border-line text-xs space-y-1">
                          <div className="font-semibold text-ink">{wi.prompt}</div>
                          <div className="text-danger">Jawabanmu: {wi.selected}</div>
                          <div className="text-success font-semibold">Benar: {wi.correct}</div>
                          {wi.explanation && <div className="text-muted">{wi.explanation}</div>}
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
    </div>
  );
}
