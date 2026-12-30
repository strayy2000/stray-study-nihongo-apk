import { useState } from 'react';
import {
  X,
  Cloud,
  RefreshCw,
  LogOut,
  Palette,
  Bell,
  Volume2,
  User,
} from 'lucide-react';
import type { AppSettings, ThemeId } from '../types';
import {
  FIXED_ACCOUNTS,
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
  const [authTab, setAuthTab] = useState<'preset' | 'other'>('preset');
  const [presetUser, setPresetUser] = useState<'user1' | 'user2'>('user1');
  const [customName, setCustomName] = useState('');
  const [password, setPassword] = useState('');
  const [authErr, setAuthErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleLogin(register = false) {
    setAuthErr('');
    setBusy(true);
    try {
      if (authTab === 'preset') {
        const res = await loginAccount(presetUser, password, true);
        if (!res.ok || !res.username) {
          setAuthErr(res.error || 'Gagal login.');
        } else {
          setPassword('');
          onLoginSuccess(res.username);
        }
      } else {
        const res = register
          ? await registerAccount(customName, password)
          : await loginAccount(customName, password, false);
        if (!res.ok || !res.username) {
          setAuthErr(res.error || 'Gagal memproses akun.');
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
            <div className="space-y-3">
              <p className="text-xs text-muted">
                Masuk pakai akun yang sama seperti di website agar semua progres hafalan lamamu langsung muncul.
              </p>

              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-subtle">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('preset');
                    setAuthErr('');
                    setPassword('');
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold transition ${
                    authTab === 'preset' ? 'bg-surface text-ink shadow-sm' : 'text-muted'
                  }`}
                >
                  U1 / U2
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('other');
                    setAuthErr('');
                    setPassword('');
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold transition ${
                    authTab === 'other' ? 'bg-surface text-ink shadow-sm' : 'text-muted'
                  }`}
                >
                  Akun Lain / Daftar
                </button>
              </div>

              {authTab === 'preset' ? (
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(FIXED_ACCOUNTS) as Array<'user1' | 'user2'>).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setPresetUser(u)}
                      className={`py-2 rounded-xl text-xs font-bold border ${
                        presetUser === u
                          ? 'bg-navy text-navy-text border-navy'
                          : 'bg-surface text-ink border-line'
                      }`}
                    >
                      {FIXED_ACCOUNTS[u]} ({u})
                    </button>
                  ))}
                </div>
              ) : (
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Nama akun (3–16 huruf kecil/angka/_)"
                  className="w-full px-3 py-2.5 rounded-xl border border-line bg-canvas text-ink text-sm focus:outline-none focus:border-primary"
                />
              )}

              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={authTab === 'preset' ? 'Password akun' : 'PIN (4–8 angka)'}
                className="w-full px-3 py-2.5 rounded-xl border border-line bg-canvas text-ink text-sm focus:outline-none focus:border-primary"
              />

              {authErr && <div className="text-xs font-semibold text-danger">{authErr}</div>}

              <div className={authTab === 'other' ? 'grid grid-cols-2 gap-2' : ''}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleLogin(false)}
                  className="w-full py-2.5 rounded-xl text-xs font-bold bg-primary text-white disabled:opacity-60"
                >
                  {busy ? 'Memproses…' : 'Login'}
                </button>
                {authTab === 'other' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleLogin(true)}
                    className="w-full py-2.5 rounded-xl text-xs font-bold border border-primary bg-primary-soft text-accent disabled:opacity-60"
                  >
                    Daftar Baru
                  </button>
                )}
              </div>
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
