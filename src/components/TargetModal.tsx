import { useMemo, useState } from 'react';
import { ArrowLeft, Calendar, Check, ChevronRight, Info } from 'lucide-react';
import type { JlptLevel, TargetJlptConfig } from '../types';
import {
  calcAutoPace,
  calcDaysLeft,
  calcEstimatedFinishDate,
  getUpcomingJlptSessions,
} from '../services/jlptTarget';

interface TargetModalProps {
  currentConfig: TargetJlptConfig;
  wordStatsByLevel: Record<JlptLevel, { total: number; learned: number }>;
  onSave: (cfg: TargetJlptConfig) => void;
  onClose: () => void;
}

export function TargetModal({
  currentConfig,
  wordStatsByLevel,
  onSave,
  onClose,
}: TargetModalProps) {
  const sessions = useMemo(() => getUpcomingJlptSessions(), []);
  const [level, setLevel] = useState<JlptLevel>(currentConfig.level);
  const [sessionType, setSessionType] = useState<TargetJlptConfig['sessionType']>(
    currentConfig.sessionType
  );
  const [targetDate, setTargetDate] = useState(currentConfig.targetDate || sessions[0].dateStr);
  const [customPace, setCustomPace] = useState<number | null>(currentConfig.customPace);

  const stats = wordStatsByLevel[level] || { total: 0, learned: 0 };
  const remaining = Math.max(0, stats.total - stats.learned);
  const daysLeft = calcDaysLeft(targetDate);
  const autoPace = calcAutoPace(remaining, daysLeft);
  const activePace = customPace ?? autoPace;
  const estFinish = calcEstimatedFinishDate(remaining, activePace);

  const presetValues = [...new Set([autoPace || 15, 25, 50])].sort((a, b) => a - b);

  function selectSession(type: 'july' | 'december', dateStr: string) {
    setSessionType(type);
    setTargetDate(dateStr);
    setCustomPace(null);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-canvas safe-top safe-bottom animate-slide-up"
      role="dialog"
      aria-modal="true"
      aria-label="Atur Target JLPT"
    >
      {/* Header */}
      <div className="flex items-center gap-3 px-[14px] py-3 border-b border-line bg-surface">
        <button
          type="button"
          onClick={onClose}
          className="w-9 h-9 rounded-full flex items-center justify-center text-ink hover:bg-subtle"
          aria-label="Kembali"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h2 className="text-lg font-bold text-ink leading-tight">Atur Target JLPT</h2>
          <p className="text-xs text-muted">Stray Study Nihongo</p>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-[14px] py-4 space-y-5">
        {/* Level Target */}
        <section className="space-y-2">
          <h3 className="text-sm font-bold text-ink">Pilih Level Target</h3>
          <div className="grid grid-cols-3 gap-2.5">
            {(['n4', 'n3', 'n2'] as JlptLevel[]).map((lv) => {
              const active = level === lv;
              return (
                <button
                  key={lv}
                  type="button"
                  onClick={() => {
                    setLevel(lv);
                    setCustomPace(null);
                  }}
                  className={`py-3.5 px-3 rounded-2xl border font-bold text-base flex items-center justify-between transition ${
                    active
                      ? 'bg-navy text-navy-text border-navy'
                      : 'bg-surface text-ink border-line'
                  }`}
                >
                  <span>{lv.toUpperCase()}</span>
                  {active && (
                    <span className="w-5 h-5 rounded-full bg-white text-navy flex items-center justify-center">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Session Selection */}
        <section className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-bold text-ink">Sesi Ujian JLPT</h3>
            <span className="text-[11px] text-muted">Otomatis Minggu ke-1 Juli &amp; Desember</span>
          </div>

          <div className="space-y-2.5">
            {sessions.map((s) => {
              const selected = sessionType === s.sessionType && targetDate === s.dateStr;
              return (
                <button
                  key={s.dateStr}
                  type="button"
                  onClick={() => selectSession(s.sessionType, s.dateStr)}
                  className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition ${
                    selected
                      ? 'bg-primary-soft border-primary'
                      : 'bg-surface border-line'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        selected ? 'bg-primary border-primary text-white' : 'border-line bg-surface'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-ink">{s.label}</div>
                      <div className="text-xs text-muted">{s.formattedFull}</div>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-bold shrink-0 tabular-nums ${
                      selected ? 'bg-primary text-white' : 'bg-subtle text-ink'
                    }`}
                  >
                    H-{s.daysLeft}
                  </span>
                </button>
              );
            })}

            {/* Custom Date */}
            <div
              className={`p-3.5 rounded-2xl border transition space-y-2 ${
                sessionType === 'custom' ? 'bg-primary-soft border-primary' : 'bg-surface border-line'
              }`}
            >
              <button
                type="button"
                onClick={() => setSessionType('custom')}
                className="w-full flex items-center justify-between gap-2 text-left"
              >
                <div className="flex items-center gap-2.5">
                  <Calendar className="w-4 h-4 text-accent" />
                  <span className="text-sm font-bold text-ink">Atur Tanggal Sendiri (Custom)</span>
                </div>
                <ChevronRight className="w-4 h-4 text-muted" />
              </button>
              {sessionType === 'custom' && (
                <input
                  type="date"
                  value={targetDate}
                  min={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => {
                    if (e.target.value) {
                      setTargetDate(e.target.value);
                      setCustomPace(null);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-line bg-surface text-ink text-sm"
                />
              )}
            </div>
          </div>
        </section>

        {/* Pace Calculator */}
        <section className="space-y-2">
          <h3 className="text-sm font-bold text-ink">Pace Belajar Otomatis</h3>
          <div className="ocean-card p-4 space-y-3.5">
            <div className="px-3 py-2 rounded-xl bg-primary-soft text-xs font-medium text-ink tabular-nums">
              Sisa {remaining.toLocaleString('id-ID')} kata ÷ {Math.max(1, daysLeft)} hari
            </div>
            <div className="text-2xl font-extrabold text-ink tabular-nums">
              {activePace} <span className="text-base font-bold">kata / hari</span>
            </div>
            <input
              type="range"
              min={1}
              max={100}
              value={Math.min(100, Math.max(1, activePace))}
              onChange={(e) => setCustomPace(Number(e.target.value))}
              className="w-full accent-[var(--primary)]"
              aria-label="Target kata per hari"
            />
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-muted">Presets:</span>
              {presetValues.map((val) => {
                const isActive = activePace === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setCustomPace(val === autoPace ? null : val)}
                    className={`px-3 py-1 rounded-full font-bold tabular-nums border transition ${
                      isActive
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface text-ink border-line'
                    }`}
                  >
                    {val}
                  </button>
                );
              })}
              <span className="text-muted">kata/hari</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted pt-1">
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>Estimasi selesai: {estFinish}</span>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Save Button */}
      <div className="px-[14px] py-3 bg-surface border-t border-line">
        <button
          type="button"
          onClick={() =>
            onSave({
              level,
              sessionType,
              targetDate,
              customPace,
            })
          }
          className="w-full py-3.5 rounded-2xl text-sm font-bold text-white flex items-center justify-center gap-2 active:scale-[0.99] transition"
          style={{
            background: 'linear-gradient(90deg, var(--navy) 0%, var(--primary) 100%)',
          }}
        >
          <span>Simpan Target</span>
          <ArrowLeft className="w-4 h-4 rotate-180" />
        </button>
      </div>
    </div>
  );
}
