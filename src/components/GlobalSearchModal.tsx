import { useMemo, useState } from 'react';
import { Search, Volume2, X, BookOpen, Languages } from 'lucide-react';
import type { DatasetKey, JlptLevel, SearchIndex } from '../types';
import { formatDayName, getDatasetLabel } from '../utils/format';
import { speakJapanese } from '../services/tts';

interface GlobalSearchModalProps {
  index: SearchIndex | null;
  ttsRate: 1.0 | 0.8;
  onSelectKotoba: (dataset: DatasetKey, day: number, no: number) => void;
  onSelectBunpou: (level: JlptLevel, chapterNum: number, grammarId: number) => void;
  onClose: () => void;
}

export function GlobalSearchModal({
  index,
  ttsRate,
  onSelectKotoba,
  onSelectBunpou,
  onClose,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'kotoba' | 'bunpou'>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | JlptLevel>('all');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!index || !q) return { kotoba: [], bunpou: [] };

    const kotobaMatches: SearchIndex['kotoba'] = [];
    if (kindFilter === 'all' || kindFilter === 'kotoba') {
      for (const item of index.kotoba) {
        const [ds, , , word, reading, meaning] = item;
        if (levelFilter !== 'all') {
          if (levelFilter === 'n4' && !ds.startsWith('n4')) continue;
          if (levelFilter !== 'n4' && ds !== levelFilter) continue;
        }
        if (
          word.toLowerCase().includes(q) ||
          reading.toLowerCase().includes(q) ||
          meaning.toLowerCase().includes(q)
        ) {
          kotobaMatches.push(item);
          if (kotobaMatches.length >= 60) break;
        }
      }
    }

    const bunpouMatches: SearchIndex['bunpou'] = [];
    if (kindFilter === 'all' || kindFilter === 'bunpou') {
      for (const item of index.bunpou) {
        const [lv, , , title, meaning] = item;
        if (levelFilter !== 'all' && lv !== levelFilter) continue;
        if (title.toLowerCase().includes(q) || meaning.toLowerCase().includes(q)) {
          bunpouMatches.push(item);
          if (bunpouMatches.length >= 40) break;
        }
      }
    }

    return { kotoba: kotobaMatches, bunpou: bunpouMatches };
  }, [index, query, kindFilter, levelFilter]);

  const totalCount = results.kotoba.length + results.bunpou.length;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-canvas safe-top safe-bottom animate-slide-up"
      role="dialog"
      aria-modal="true"
      aria-label="Pencarian Global"
    >
      {/* Search Bar Header */}
      <div className="px-[14px] py-3 bg-surface border-b border-line space-y-2.5">
        <div className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-2xl bg-subtle border border-line">
            <Search className="w-4 h-4 text-muted shrink-0" />
            <input
              autoFocus
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari kanji, bacaan, arti, atau pola bunpou…"
              className="flex-1 bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none min-w-0"
            />
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center border border-line bg-surface text-ink shrink-0"
            aria-label="Tutup pencarian"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter Chips */}
        <div className="flex items-center justify-between gap-2 overflow-x-auto pb-0.5">
          <div className="flex items-center gap-1.5 shrink-0">
            {(
              [
                ['all', 'Semua'],
                ['kotoba', 'Kotoba'],
                ['bunpou', 'Bunpou'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(k)}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                  kindFilter === k
                    ? 'bg-primary text-white border-primary'
                    : 'bg-surface text-muted border-line'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {(['all', 'n4', 'n3', 'n2'] as const).map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => setLevelFilter(lv)}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                  levelFilter === lv
                    ? 'bg-navy text-navy-text border-navy'
                    : 'bg-surface text-muted border-line'
                }`}
              >
                {lv === 'all' ? 'All' : lv.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Results */}
      <div className="flex-1 overflow-y-auto px-[14px] py-3 space-y-4">
        {!query.trim() ? (
          <div className="py-12 text-center space-y-2">
            <Search className="w-8 h-8 text-muted mx-auto opacity-60" />
            <div className="text-sm font-bold text-ink">Kamus Mini JLPT Lintas Level</div>
            <p className="text-xs text-muted max-w-xs mx-auto">
              Cari di {index ? index.kotoba.length.toLocaleString('id-ID') : '7.504'} kosakata &amp;{' '}
              {index ? index.bunpou.length : '349'} pola bunpou (N4, N3, N2). Ketuk hasil kotoba untuk langsung melihat contoh kalimat!
            </p>
          </div>
        ) : totalCount === 0 ? (
          <div className="py-12 text-center text-sm text-muted">
            Tidak ditemukan hasil untuk “{query}”.
          </div>
        ) : (
          <>
            {results.kotoba.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Kotoba ({results.kotoba.length})</span>
                </div>
                <div className="space-y-2">
                  {results.kotoba.map(([ds, day, no, word, reading, meaning]) => (
                    <div
                      key={`${ds}-${day}-${no}-${word}`}
                      onClick={() => onSelectKotoba(ds, day, no)}
                      className="ocean-card p-3 flex items-center justify-between gap-2 cursor-pointer active:scale-[0.99] transition"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary-soft text-accent">
                            {getDatasetLabel(ds)} · {formatDayName(ds, day)}
                          </span>
                          <span className="text-[10px] text-muted">No. {no}</span>
                        </div>
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="text-base font-bold text-ink">{word}</span>
                          <span className="text-xs font-medium text-accent">{reading}</span>
                        </div>
                        <div className="text-xs text-muted truncate">{meaning}</div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          speakJapanese(word, ttsRate);
                        }}
                        className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center bg-primary-soft text-accent border border-line"
                        aria-label={`Dengar ${word}`}
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {results.bunpou.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
                  <Languages className="w-3.5 h-3.5" />
                  <span>Bunpou ({results.bunpou.length})</span>
                </div>
                <div className="space-y-2">
                  {results.bunpou.map(([lv, ch, gid, title, meaning]) => (
                    <div
                      key={`${lv}-${gid}`}
                      onClick={() => onSelectBunpou(lv, ch, gid)}
                      className="ocean-card p-3 cursor-pointer active:scale-[0.99] transition"
                    >
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-subtle text-ink">
                          {lv.toUpperCase()} · Bab {ch}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-ink">{title}</div>
                      <div className="text-xs text-muted mt-0.5">{meaning}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
