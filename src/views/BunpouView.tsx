import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Search,
  Volume2,
  Eye,
  EyeOff,
  ChevronRight,
  ClipboardCheck,
} from 'lucide-react';
import type { BunpouDataset, JlptLevel, QuizHistoryItem } from '../types';
import { renderBunpouMarkup, stripHtml } from '../utils/format';
import { speakJapanese } from '../services/tts';

interface BunpouViewProps {
  level: JlptLevel;
  data: BunpouDataset | null;
  selectedChapter: number | null;
  selectedGrammarId: number | null;
  ttsRate: 1.0 | 0.8;
  onChangeLevel: (lv: JlptLevel) => void;
  onSelectChapter: (ch: number | null) => void;
  onSelectGrammar: (gid: number | null) => void;
  onSaveQuizHistory: (item: QuizHistoryItem) => void;
}

export function BunpouView({
  level,
  data,
  selectedChapter,
  selectedGrammarId,
  ttsRate,
  onChangeLevel,
  onSelectChapter,
  onSelectGrammar,
  onSaveQuizHistory,
}: BunpouViewProps) {
  const [query, setQuery] = useState('');
  const [showFg, setShowFg] = useState(true);
  const [showAr, setShowAr] = useState(true);

  // Active chapter quiz state
  const [quizActive, setQuizActive] = useState<{
    chapterNum: number;
    kind: 'short' | 'sim';
    answers: Record<number, number>;
    submitted: boolean;
    startedAt: number;
  } | null>(null);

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

  // Grammar detail view
  if (activeGrammar) {
    return (
      <div className={`px-[14px] pt-2 pb-6 space-y-3 ${showFg ? '' : 'nofg'} ${showAr ? '' : 'noar'}`}>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onSelectGrammar(null)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-accent py-1"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali</span>
          </button>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowFg((v) => !v)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border flex items-center gap-1 ${
                showFg ? 'bg-primary-soft text-accent border-primary' : 'bg-surface text-muted border-line'
              }`}
            >
              {showFg ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              Furigana
            </button>
            <button
              type="button"
              onClick={() => setShowAr((v) => !v)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                showAr ? 'bg-primary-soft text-accent border-primary' : 'bg-surface text-muted border-line'
              }`}
            >
              Arti
            </button>
          </div>
        </div>

        <div className="ocean-card p-4 space-y-2">
          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-primary-soft text-accent">
            BUNPOU {level.toUpperCase()}
          </span>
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
            <h3 className="text-xs font-bold uppercase tracking-wide text-muted">Pola Pembentukan</h3>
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
            <h3 className="text-xs font-bold uppercase tracking-wide text-muted">Contoh Kalimat</h3>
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
      </div>
    );
  }

  // Chapter quiz view
  if (quizActive && activeChapter) {
    const questions = quizActive.kind === 'sim' ? activeChapter.simQuiz : activeChapter.shortQuiz;
    const correctCount = questions.reduce(
      (acc, q, idx) => acc + (quizActive.answers[idx] === q.answer ? 1 : 0),
      0
    );
    const score = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;

    function handleSubmit() {
      if (!quizActive || !activeChapter) return;
      setQuizActive({ ...quizActive, submitted: true });
      const wrongItems = questions
        .map((q, idx) =>
          quizActive.answers[idx] !== q.answer
            ? {
                prompt: stripHtml(renderBunpouMarkup(q.prompt)),
                selected:
                  quizActive.answers[idx] !== undefined
                    ? stripHtml(q.choices[quizActive.answers[idx]] || '')
                    : '(kosong)',
                correct: stripHtml(q.choices[q.answer] || ''),
                explanation: stripHtml(q.explanation),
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
        title: `Bunpou ${level.toUpperCase()} · ${activeChapter.label} (${quizActive.kind === 'sim' ? 'Simulasi' : 'Kuis Singkat'})`,
        score,
        correct: correctCount,
        total: questions.length,
        durationSec: Math.max(1, Math.round((Date.now() - quizActive.startedAt) / 1000)),
        wrongItems,
      });
    }

    return (
      <div className="px-[14px] pt-2 pb-6 space-y-3">
        <button
          type="button"
          onClick={() => setQuizActive(null)}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-accent py-1"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke {activeChapter.label}</span>
        </button>

        <div className="ocean-card p-4">
          <div className="text-sm font-bold text-ink">
            {quizActive.kind === 'sim' ? 'Simulasi' : 'Kuis Singkat'} · {activeChapter.label}
          </div>
          {quizActive.submitted && (
            <div className="mt-2 p-3 rounded-xl bg-primary-soft text-sm font-bold text-ink">
              Skor: {score}% ({correctCount} / {questions.length} benar)
            </div>
          )}
        </div>

        <div className="space-y-3">
          {questions.map((q, idx) => {
            const chosen = quizActive.answers[idx];
            return (
              <div key={idx} className="ocean-card p-3.5 space-y-2.5">
                <div className="text-[11px] font-bold text-muted">Soal {idx + 1}</div>
                <div
                  className="text-sm font-medium text-ink leading-[1.9]"
                  dangerouslySetInnerHTML={{ __html: renderBunpouMarkup(q.prompt) }}
                />
                <div className="space-y-1.5">
                  {q.choices.map((c, ci) => {
                    const isPicked = chosen === ci;
                    const isRight = ci === q.answer;
                    let cls = 'bg-canvas border-line text-ink';
                    if (quizActive.submitted) {
                      if (isRight) cls = 'bg-success-soft border-success text-success font-bold';
                      else if (isPicked) cls = 'bg-danger-soft border-danger text-danger';
                    } else if (isPicked) {
                      cls = 'bg-primary-soft border-primary text-ink font-bold';
                    }
                    return (
                      <button
                        key={ci}
                        type="button"
                        disabled={quizActive.submitted}
                        onClick={() =>
                          setQuizActive({
                            ...quizActive,
                            answers: { ...quizActive.answers, [idx]: ci },
                          })
                        }
                        className={`w-full text-left px-3 py-2 rounded-xl border text-xs leading-relaxed transition ${cls}`}
                        dangerouslySetInnerHTML={{ __html: renderBunpouMarkup(c) }}
                      />
                    );
                  })}
                </div>
                {quizActive.submitted && (
                  <div className="p-2.5 rounded-xl bg-subtle text-xs text-[var(--ink-body)] space-y-1">
                    <div dangerouslySetInnerHTML={{ __html: renderBunpouMarkup(q.explanation) }} />
                    {q.translation && <div className="text-muted italic">{q.translation}</div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {!quizActive.submitted && (
          <button
            type="button"
            onClick={handleSubmit}
            className="w-full py-3.5 rounded-2xl bg-primary text-white text-sm font-bold"
          >
            Selesai &amp; Lihat Nilai
          </button>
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
                onClick={() =>
                  setQuizActive({
                    chapterNum: activeChapter.num,
                    kind: 'short',
                    answers: {},
                    submitted: false,
                    startedAt: Date.now(),
                  })
                }
                className="py-2.5 px-3 rounded-2xl bg-primary text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>Kuis ({activeChapter.shortQuiz.length})</span>
              </button>
            )}
            {activeChapter.simQuiz.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setQuizActive({
                    chapterNum: activeChapter.num,
                    kind: 'sim',
                    answers: {},
                    submitted: false,
                    startedAt: Date.now(),
                  })
                }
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
