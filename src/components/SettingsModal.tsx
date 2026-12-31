import { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Cloud,
  RefreshCw,
  LogOut,
  Palette,
  Bell,
  Volume2,
  User,
  Search,
  Lock,
  Info,
  ChevronRight,
} from 'lucide-react';
import type { AppSettings, ThemeId } from '../types';
import {
  FIXED_ACCOUNTS,
  fetchAccountNames,
  getAccountLabel,
  loginAccount,
  registerAccount,
} from '../services/firebase';
import { speakJapanese } from '../services/tts';

interface SettingsModalProps {
  currentUser: string;
  syncStatus: string;
  isSyncing: boolean;
  settings: AppSettings;
  reminderMessage: string;
  onLoginSuccess: (username: string) => void;
  onLogout: () => void;
  onManualSync: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onClose: () => void;
}

const THEMES: Array<{ id: ThemeId; name: string; swatch: string }> = [
  { id: 'blue', name: 'Blue', swatch: '#28B5EC' },
  { id: 'dark', name: 'Dark', swatch: '#0F172A' },
  { id: 'green', name: 'Green', swatch: '#2CA87F' },
  { id: 'purple', name: 'Purple', swatch: '#8A73C4' },
];

export function SettingsModal({
  currentUser,
  syncStatus,
  isSyncing,
  settings,
  reminderMessage,
  onLoginSuccess,
  onLogout,
  onManualSync,
  onUpdateSettings,
  onClose,
}: SettingsModalProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [accountType, setAccountType] = useState<'custom' | 'user1' | 'user2'>('custom');
  const [customName, setCustomName] = useState('');
  const [password, setPassword] = useState('');
  const [authErr, setAuthErr] = useState('');
  const [busy, setBusy] = useState(false);

  const [showNameSearch, setShowNameSearch] = useState(false);
  const [accountNames, setAccountNames] = useState<string[] | null>(null);
  const [loadingNames, setLoadingNames] = useState(false);
  const [nameSearchErr, setNameSearchErr] = useState('');
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  const isPresetLogin = authMode === 'login' && accountType !== 'custom';
  const trimmedName = customName.trim().toLowerCase();
  const hasMinQuery = trimmedName.length >= 2;

  const filteredNames = useMemo(() => {
    if (!hasMinQuery) return [];
    const list = accountNames || [];
    return list.filter((n) => n.toLowerCase().includes(trimmedName));
  }, [accountNames, hasMinQuery, trimmedName]);

  async function loadAccountNames() {
    setLoadingNames(true);
    setNameSearchErr('');
    try {
      const res = await fetchAccountNames();
      if (res.ok) {
        setAccountNames(res.names);
      } else {
        setNameSearchErr(res.error || 'Gagal memuat daftar nama akun.');
      }
    } finally {
      setLoadingNames(false);
    }
  }

  useEffect(() => {
    if (showNameSearch && hasMinQuery && accountNames === null && !loadingNames && !nameSearchErr) {
      void loadAccountNames();
    }
  }, [showNameSearch, hasMinQuery, accountNames, loadingNames, nameSearchErr]);

  function handleCariClick() {
    if (!showNameSearch) {
      setShowNameSearch(true);
    } else if (hasMinQuery) {
      void loadAccountNames();
    } else {
      setShowNameSearch(false);
    }
  }

  async function handleSubmit() {
    setAuthErr('');
    setBusy(true);
    try {
      if (authMode === 'register') {
        const res = await registerAccount(customName, password);
        if (!res.ok || !res.username) {
          setAuthErr(res.error || 'Gagal mendaftar akun.');
        } else {
          setPassword('');
          setCustomName('');
          onLoginSuccess(res.username);
        }
      } else if (accountType !== 'custom') {
        const res = await loginAccount(accountType, password, true);
        if (!res.ok || !res.username) {
          setAuthErr(res.error || 'Gagal login.');
        } else {
          setPassword('');
          onLoginSuccess(res.username);
        }
      } else {
        const res = await loginAccount(customName, password, false);
        if (!res.ok || !res.username) {
          setAuthErr(res.error || 'Gagal login.');
        } else {
          setPassword('');
          setCustomName('');
          onLoginSuccess(res.username);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-canvas safe-top safe-bottom animate-slide-up"
      role="dialog"
      aria-modal="true"
      aria-label="Akun dan Pengaturan"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-[14px] py-3 bg-surface border-b border-line">
        <div>
          <h2 className="text-lg font-bold text-ink leading-tight">Akun &amp; Pengaturan</h2>
          <p className="text-xs text-muted">Tersinkron dengan akun website kamu</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-9 h-9 rounded-full flex items-center justify-center border border-line bg-surface text-ink"
          aria-label="Tutup pengaturan"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-[14px] py-4 space-y-4">
        {/* 1. Akun & Sinkronisasi Firebase */}
        <section className="ocean-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-accent" />
              <h3 className="text-sm font-bold text-ink">Akun &amp; Sinkronisasi</h3>
            </div>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-primary-soft text-accent">
              {currentUser ? getAccountLabel(currentUser) : 'Belum Login'}
            </span>
          </div>

          {currentUser ? (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-subtle text-xs text-[var(--ink-body)] space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-ink">
                  <Cloud className="w-3.5 h-3.5 text-primary" />
                  <span>Aktif sebagai {getAccountLabel(currentUser)}</span>
                </div>
                <div className="text-muted">{syncStatus}</div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={onManualSync}
                  className="py-2.5 px-3 rounded-xl text-xs font-bold bg-primary text-white flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>Sinkronkan</span>
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="py-2.5 px-3 rounded-xl text-xs font-bold border border-line bg-surface text-danger flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Keluar</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Underline Tabs: Masuk | Daftar Baru */}
              <div className="flex items-center gap-6 border-b border-line">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setAuthErr('');
                    setShowNameSearch(false);
                  }}
                  className={`relative pb-2.5 text-sm transition ${
                    authMode === 'login'
                      ? 'text-ink font-extrabold'
                      : 'text-muted font-semibold hover:text-ink'
                  }`}
                >
                  Masuk
                  {authMode === 'login' && (
                    <span className="absolute left-0 right-0 -bottom-px h-[2.5px] rounded-full bg-navy" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setAuthErr('');
                    setShowNameSearch(false);
                    setShowForgotHelp(false);
                  }}
                  className={`relative pb-2.5 text-sm transition ${
                    authMode === 'register'
                      ? 'text-ink font-extrabold'
                      : 'text-muted font-semibold hover:text-ink'
                  }`}
                >
                  Daftar Baru
                  {authMode === 'register' && (
                    <span className="absolute left-0 right-0 -bottom-px h-[2.5px] rounded-full bg-navy" />
                  )}
                </button>
              </div>

              {/* Slim Account Type Chips (Masuk only) */}
              {authMode === 'login' && (
                <div className="flex items-center gap-2">
                  {(
                    [
                      ['custom', 'Akun Saya'],
                      ['user1', 'U1'],
                      ['user2', 'U2'],
                    ] as const
                  ).map(([val, label]) => {
                    const active = accountType === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          setAccountType(val);
                          setAuthErr('');
                          if (val !== 'custom') {
                            setShowNameSearch(false);
                            setPassword('');
                          }
                        }}
                        className={`px-3.5 py-1.5 rounded-full border text-xs font-bold transition ${
                          active
                            ? 'bg-navy text-navy-text border-navy'
                            : 'bg-surface text-muted border-line hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Account Name Input (+ inline Cari & hairline list) */}
              {isPresetLogin ? (
                <p className="text-xs text-muted leading-relaxed">
                  Masuk ke akun bawaan{' '}
                  <strong className="text-ink">
                    {FIXED_ACCOUNTS[accountType]} ({accountType})
                  </strong>
                  .
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-bold text-ink">Nama akun</span>
                    {authMode === 'register' && (
                      <span className="text-[11px] text-muted">
                        3–16 huruf kecil, angka, atau _
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 rounded-[14px] border border-line bg-canvas px-3 py-1.5 transition focus-within:border-primary focus-within:bg-surface">
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => {
                        const v = e.target.value;
                        setCustomName(v);
                        if (v.trim().length < 2) setShowNameSearch(false);
                      }}
                      placeholder={
                        authMode === 'register'
                          ? 'Contoh: budi_jp'
                          : 'Ketik atau cari nama akun…'
                      }
                      aria-label="Nama akun"
                      className="flex-1 min-w-0 py-1.5 bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
                    />
                    {authMode === 'login' && (
                      <button
                        type="button"
                        onClick={handleCariClick}
                        aria-expanded={showNameSearch}
                        className="px-2.5 py-1.5 rounded-[10px] bg-primary-soft text-accent text-xs font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 transition"
                      >
                        <Search className="w-3.5 h-3.5 shrink-0" />
                        <span>Cari</span>
                      </button>
                    )}
                  </div>

                  {authMode === 'login' && showNameSearch && (
                    <div className="rounded-2xl border border-line bg-surface overflow-hidden shadow-sm">
                      {!hasMinQuery ? (
                        <div className="px-3.5 py-3 text-xs text-muted text-center">
                          Ketik minimal 2 huruf nama akun di atas untuk mencari.
                        </div>
                      ) : loadingNames ? (
                        <div className="px-3.5 py-3 text-xs text-muted text-center">
                          Mencari nama akun…
                        </div>
                      ) : nameSearchErr ? (
                        <div className="px-3.5 py-3 text-center space-y-2">
                          <div className="text-xs font-semibold text-danger">
                            {nameSearchErr}
                          </div>
                          <button
                            type="button"
                            onClick={() => void loadAccountNames()}
                            className="px-3 py-1 rounded-full border border-line bg-subtle text-[11px] font-bold text-ink"
                          >
                            Coba lagi
                          </button>
                        </div>
                      ) : filteredNames.length === 0 ? (
                        <div className="px-3.5 py-3 text-xs text-muted text-center">
                          Nama akun tidak ditemukan.
                        </div>
                      ) : (
                        <>
                          <div className="max-h-52 overflow-y-auto divide-y divide-line">
                            {filteredNames.slice(0, 10).map((name, idx) => (
                              <button
                                key={name}
                                type="button"
                                onClick={() => {
                                  setCustomName(name);
                                  setShowNameSearch(false);
                                  setAuthErr('');
                                  setTimeout(() => pinInputRef.current?.focus(), 50);
                                }}
                                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left hover:bg-subtle active:bg-subtle transition"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${
                                      idx % 2 === 0
                                        ? 'bg-success-soft text-success'
                                        : 'bg-primary-soft text-accent'
                                    }`}
                                  >
                                    {name.charAt(0).toUpperCase()}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-[13.5px] font-bold text-ink truncate">
                                      {name}
                                    </div>
                                    <div className="text-[11px] text-muted">
                                      Ketuk untuk pilih
                                    </div>
                                  </div>
                                </div>
                                <ChevronRight className="w-4 h-4 text-muted shrink-0" />
                              </button>
                            ))}
                          </div>
                          <div className="px-3.5 py-2 bg-subtle border-t border-line flex items-center justify-between text-[11px] text-muted">
                            <span>
                              {filteredNames.length > 10
                                ? `Menampilkan 10 dari ${filteredNames.length} cocok`
                                : `${filteredNames.length} akun cocok`}
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowNameSearch(false)}
                              className="font-bold text-accent"
                            >
                              Tutup
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* PIN / Password Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">
                    {isPresetLogin ? 'Password akun' : 'PIN (4–8 angka)'}
                  </span>
                  {authMode === 'login' && (
                    <button
                      type="button"
                      onClick={() => setShowForgotHelp((v) => !v)}
                      aria-expanded={showForgotHelp}
                      className="text-xs font-bold text-accent hover:underline"
                    >
                      Lupa?
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2.5 rounded-[14px] border border-line bg-canvas px-3 py-2.5 transition focus-within:border-primary focus-within:bg-surface">
                  <Lock className="w-4 h-4 text-muted shrink-0" />
                  <input
                    ref={pinInputRef}
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !busy) void handleSubmit();
                    }}
                    placeholder={
                      isPresetLogin ? 'Masukkan password akun' : 'Masukkan PIN kamu'
                    }
                    className="flex-1 min-w-0 bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
                  />
                </div>
              </div>

              {authErr && <div className="text-xs font-semibold text-danger">{authErr}</div>}

              {/* Single Full-Width Pill CTA */}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSubmit()}
                className={`w-full py-3 rounded-full text-xs font-extrabold shadow-sm active:scale-[0.99] transition disabled:opacity-60 ${
                  authMode === 'register'
                    ? 'bg-primary text-white'
                    : 'bg-navy text-navy-text'
                }`}
              >
                {busy
                  ? 'Memproses…'
                  : authMode === 'register'
                    ? 'Daftar Akun Baru'
                    : 'Masuk ke Akun'}
              </button>

              {/* Clean Footer Help Strip / Soft Admin Callout */}
              {authMode === 'login' &&
                (showForgotHelp ? (
                  <div className="rounded-2xl bg-primary-soft p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-ink">Lupa Password / PIN?</span>
                      <button
                        type="button"
                        onClick={() => setShowForgotHelp(false)}
                        className="text-[11px] font-bold text-accent"
                      >
                        Tutup
                      </button>
                    </div>
                    <p className="text-[var(--ink-body)] leading-relaxed">
                      Demi keamanan progres belajarmu, reset password atau PIN dibantu langsung oleh{' '}
                      <strong className="text-ink">Admin (pembuat aplikasi)</strong>. Silakan hubungi Admin sambil menyebutkan{' '}
                      <strong className="text-ink">nama akun</strong> kamu.
                    </p>
                  </div>
                ) : (
                  <div className="pt-3 border-t border-line flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowForgotHelp(true)}
                      className="inline-flex items-center gap-1.5 text-[11.5px] text-muted hover:text-ink text-center"
                    >
                      <Info className="w-3.5 h-3.5 text-accent shrink-0" />
                      <span>
                        Reset {isPresetLogin ? 'password' : 'PIN'}:{' '}
                        <strong className="text-ink">hubungi Admin (pembuat aplikasi)</strong>
                      </span>
                    </button>
                  </div>
                ))}
            </div>
          )}
        </section>

        {/* 2. Tema Warna */}
        <section className="ocean-card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-accent" />
            <h3 className="text-sm font-bold text-ink">Tema Warna</h3>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {THEMES.map((t) => {
              const active = settings.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: t.id })}
                  className={`p-2.5 rounded-xl border flex flex-col items-center gap-1.5 transition ${
                    active ? 'border-primary bg-primary-soft' : 'border-line bg-surface'
                  }`}
                >
                  <span
                    className="w-6 h-6 rounded-full border border-black/10"
                    style={{ background: t.swatch }}
                  />
                  <span className="text-[11px] font-bold text-ink">{t.name}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. Pengingat Harian (3 Sesi) */}
        <section className="ocean-card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="w-4 h-4 text-accent shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-ink leading-tight">
                  Pengingat Harian (
                  {(settings.reminderSessions || []).filter((s) => s.enabled).length} Sesi)
                </h3>
                <p className="text-[11px] text-muted truncate">
                  {(settings.reminderSessions || [])
                    .filter((s) => s.enabled)
                    .map((s) => `${s.label} ${s.time} (${s.words})`)
                    .join(' · ') || 'Tidak ada sesi aktif'}
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.reminderEnabled}
              aria-label="Aktifkan pengingat harian"
              onClick={() => onUpdateSettings({ reminderEnabled: !settings.reminderEnabled })}
              className={`w-11 h-6 rounded-full p-0.5 shrink-0 transition ${
                settings.reminderEnabled ? 'bg-primary' : 'bg-slate-400'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  settings.reminderEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
          <div className="space-y-1.5">
            {(settings.reminderSessions || []).map((slot) => (
              <div
                key={slot.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-canvas border border-line"
              >
                <span className="text-xs font-bold text-ink">
                  {slot.label}{' '}
                  <span className="font-medium text-muted">({slot.words} kata)</span>
                </span>
                <input
                  type="time"
                  aria-label={`Jam pengingat ${slot.label}`}
                  value={slot.time}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const next = settings.reminderSessions.map((s) =>
                      s.id === slot.id ? { ...s, time: e.target.value } : s
                    );
                    onUpdateSettings({
                      reminderSessions: next,
                      reminderTime: slot.id === 'malam' ? e.target.value : settings.reminderTime,
                    });
                  }}
                  className="px-2 py-1 rounded-lg border border-line bg-surface text-ink text-xs font-bold"
                />
              </div>
            ))}
          </div>
          {reminderMessage && <p className="text-[11px] text-muted">{reminderMessage}</p>}
        </section>

        {/* 4. Suara Pengucapan (TTS) */}
        <section className="ocean-card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-accent" />
            <h3 className="text-sm font-bold text-ink">Suara Pengucapan (Audio Jepang)</h3>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onUpdateSettings({ ttsRate: 1.0 })}
              className={`py-2.5 rounded-xl text-xs font-bold border ${
                settings.ttsRate === 1.0
                  ? 'bg-primary text-white border-primary'
                  : 'bg-surface text-ink border-line'
              }`}
            >
              Normal (1.0x)
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ ttsRate: 0.8 })}
              className={`py-2.5 rounded-xl text-xs font-bold border ${
                settings.ttsRate === 0.8
                  ? 'bg-primary text-white border-primary'
                  : 'bg-surface text-ink border-line'
              }`}
            >
              Pelan (0.8x)
            </button>
          </div>
          <button
            type="button"
            onClick={() => speakJapanese('こんにちは、今日も日本語を頑張りましょう！', settings.ttsRate)}
            className="w-full py-2.5 rounded-xl text-xs font-bold border border-line bg-primary-soft text-accent flex items-center justify-center gap-1.5"
          >
            <Volume2 className="w-4 h-4" />
            <span>Tes Suara Jepang</span>
          </button>
        </section>
      </div>
    </div>
  );
}
