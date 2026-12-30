import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Calendar,
  Check,
  ChevronRight,
  Info,
  Target,
} from 'lucide-react';
import type { AppSettings, JlptLevel, TargetJlptConfig } from '../types';
import {
  calcAutoPace,
  calcDaysLeft,
  calcEstimatedFinishDate,
  formatFullDateId,
  getUpcomingJlptSessions,
} from '../services/jlptTarget';

interface TargetViewProps {
  currentConfig: TargetJlptConfig;
  wordStatsByLevel: Record<JlptLevel, { total: number; learned: number }>;
  todayLearnedCount: number;
  settings: AppSettings;
  reminderMessage: string;
  onSave: (cfg: TargetJlptConfig) => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
}

export function TargetView({
  currentConfig,
  wordStatsByLevel,
  todayLearnedCount,
  settings,
  reminderMessage,
  onSave,
  onUpdateSettings,
}: TargetViewProps) {
  const sessions = useMemo(() => getUpcomingJlptSessions(), []);
  const [level, setLevel] = useState<JlptLevel>(currentConfig.level);
  const [sessionType, setSessionType] = useState<TargetJlptConfig['sessionType']>(
    currentConfig.sessionType
  );
  const [targetDate, setTargetDate] = useState(
    currentConfig.targetDate || sessions[0].dateStr
  );
  const [customPace, setCustomPace] = useState<number | null>(currentConfig.customPace);

  // Sync local draft when target config updates (e.g. after cloud sync or save)
  useEffect(() => {
    setLevel(currentConfig.level);
    setSessionType(currentConfig.sessionType);
    setTargetDate(currentConfig.targetDate || sessions[0].dateStr);
    setCustomPace(currentConfig.customPace);
  }, [
    currentConfig.level,
    currentConfig.sessionType,
    currentConfig.targetDate,
    currentConfig.customPace,
    sessions,
  ]);

  // Saved target hero metrics
  const savedStats = wordStatsByLevel[currentConfig.level] || { total: 0, learned: 0 };
  const savedRemaining = Math.max(0, savedStats.total - savedStats.learned);
  const savedDaysLeft = calcDaysLeft(currentConfig.targetDate);
  const savedAutoPace = calcAutoPace(savedRemaining, savedDaysLeft);
  const savedDailyGoal = Math.max(1, currentConfig.customPace ?? (savedAutoPace || 15));
  const savedEstFinish = calcEstimatedFinishDate(savedRemaining, savedDailyGoal);
  const dailyPct = Math.min(100, Math.round((todayLearnedCount / savedDailyGoal) * 100));
  const savedLearnedPct =
    savedStats.total > 0
      ? Math.round((savedStats.learned / savedStats.total) * 100)
      : 0;

  // Draft calculator metrics
  const stats = wordStatsByLevel[level] || { total: 0, learned: 0 };
  const remaining = Math.max(0, stats.total - stats.learned);
  const daysLeft = calcDaysLeft(targetDate);
  const autoPace = calcAutoPace(remaining, daysLeft);
  const activePace = customPace ?? autoPace;
  const estFinish = calcEstimatedFinishDate(remaining, activePace);
  const presetValues = [...new Set([autoPace || 15, 25, 50])].sort((a, b) => a - b);

  const hasUnsavedChanges =
    level !== currentConfig.level ||
    sessionType !== currentConfig.sessionType ||
    targetDate !== currentConfig.targetDate ||
    customPace !== currentConfig.customPace;

  function selectSession(type: 'july' | 'december', dateStr: string) {
    setSessionType(type);
    setTargetDate(dateStr);
    setCustomPace(null);
  }

  return (
    <div className="px-[14px] pt-2 pb-6 space-y-4">
      {/* 1. Active Target Summary Hero Card */}
      <section className="ocean-card p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-accent">
              <Target className="w-3.5 h-3.5 shrink-0" />
              <span>TARGET AKTIF · JLPT {currentConfig.level.toUpperCase()}</span>
            </div>
            <div className="text-sm font-bold text-ink mt-1">
              {formatFullDateId(currentConfig.targetDate)}
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-primary text-white text-xs font-extrabold tabular-nums shrink-0">
            H-{savedDaysLeft}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="p-2.5 rounded-xl bg-primary-soft text-center">
            <div className="text-[11px] font-medium text-muted">Hari Ini</div>
            <div className="text-sm font-extrabold text-ink tabular-nums mt-0.5">
              {todayLearnedCount}/{savedDailyGoal}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-subtle text-center">
            <div className="text-[11px] font-medium text-muted">Dihafal</div>
            <div className="text-sm font-extrabold text-ink tabular-nums mt-0.5">
              {savedStats.learned.toLocaleString('id-ID')}
            </div>
            <div className="text-[10px] font-semibold text-accent tabular-nums">
              {savedLearnedPct}%
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-subtle text-center">
            <div className="text-[11px] font-medium text-muted">Estimasi</div>
            <div className="text-[11.5px] font-extrabold text-ink leading-tight mt-0.5">
              {savedEstFinish}
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-0.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] tabular-nums">
              <span className="font-semibold text-ink">Target Hari Ini</span>
              <span className="text-muted">
                {todayLearnedCount} / {savedDailyGoal} kata · {dailyPct}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-subtle overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${Math.max(todayLearnedCount > 0 ? 4 : 0, dailyPct)}%` }}
              />
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] tabular-nums">
              <span className="font-semibold text-ink">
                Progres Total JLPT {currentConfig.level.toUpperCase()}
              </span>
              <span className="text-muted">
                {savedStats.learned.toLocaleString('id-ID')} /{' '}
                {savedStats.total.toLocaleString('id-ID')} kata · {savedLearnedPct}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-subtle overflow-hidden">
              <div
                className="h-full rounded-full bg-navy transition-all duration-300"
                style={{ width: `${Math.max(savedStats.learned > 0 ? 2 : 0, savedLearnedPct)}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. Level Target Selector */}
      <section className="space-y-2">
        <h2 className="text-sm font-bold text-ink">Pilih Level Target</h2>
        <div className="grid grid-cols-3 gap-2.5">
          {(['n4', 'n3', 'n2'] as JlptLevel[]).map((lv) => {
            const active = level === lv;
            const lvStats = wordStatsByLevel[lv] || { total: 0, learned: 0 };
            return (
              <button
                key={lv}
                type="button"
                onClick={() => {
                  setLevel(lv);
                  setCustomPace(null);
                }}
                className={`p-3 rounded-2xl border text-left transition ${
                  active
                    ? 'bg-navy text-navy-text border-navy'
                    : 'bg-surface text-ink border-line'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-base font-extrabold">{lv.toUpperCase()}</span>
                  {active && (
                    <span className="w-5 h-5 rounded-full bg-white text-navy flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                  )}
                </div>
                <div
                  className={`text-[10.5px] font-semibold tabular-nums mt-1 ${
                    active ? 'opacity-90' : 'text-muted'
                  }`}
                >
                  {lvStats.learned.toLocaleString('id-ID')}/
                  {lvStats.total.toLocaleString('id-ID')}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Sesi Ujian JLPT */}
      <section className="space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-bold text-ink">Sesi Ujian JLPT</h2>
          <span className="text-[11px] text-muted">
            Otomatis Minggu ke-1 Juli &amp; Desember
          </span>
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
                  selected ? 'bg-primary-soft border-primary' : 'bg-surface border-line'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      selected
                        ? 'bg-primary border-primary text-white'
                        : 'border-line bg-surface'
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
              sessionType === 'custom'
                ? 'bg-primary-soft border-primary'
                : 'bg-surface border-line'
            }`}
          >
            <button
              type="button"
              onClick={() => setSessionType('custom')}
              className="w-full flex items-center justify-between gap-2 text-left"
            >
              <div className="flex items-center gap-2.5">
                <Calendar className="w-4 h-4 text-accent" />
                <span className="text-sm font-bold text-ink">
                  Atur Tanggal Sendiri (Custom)
                </span>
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

      {/* 4. Pace Belajar Otomatis */}
      <section className="space-y-2">
        <h2 className="text-sm font-bold text-ink">Pace Belajar Otomatis</h2>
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

      {/* 5. Save Button */}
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
        <span>{hasUnsavedChanges ? 'Simpan Perubahan Target' : 'Simpan Target JLPT'}</span>
        <ArrowRight className="w-4 h-4" />
      </button>

      {/* 6. Pengingat Harian */}
      <section className="ocean-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-accent shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-ink leading-tight">
                Pengingat Harian
              </h2>
              <p className="text-[11px] text-muted leading-snug">
                Terhubung ke Target JLPT {currentConfig.level.toUpperCase()}
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.reminderEnabled}
            aria-label="Aktifkan pengingat harian"
            onClick={() =>
              onUpdateSettings({ reminderEnabled: !settings.reminderEnabled })
            }
            className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${
              settings.reminderEnabled ? 'bg-primary' : 'bg-slate-400'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                settings.reminderEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <label htmlFor="target-reminder-time" className="text-xs font-semibold text-ink">
            Jam Pengingat
          </label>
          <input
            id="target-reminder-time"
            type="time"
            value={settings.reminderTime}
            onChange={(e) => {
              if (e.target.value) onUpdateSettings({ reminderTime: e.target.value });
            }}
            className="px-3 py-1.5 rounded-xl bg-canvas border border-line text-sm font-bold text-ink"
          />
        </div>

        {reminderMessage && (
          <p className="text-[11px] text-muted leading-snug">{reminderMessage}</p>
        )}
      </section>
    </div>
  );
}
