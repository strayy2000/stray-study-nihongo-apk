import type {
  ApkUserData,
  DatasetKey,
  FlashcardProgressItem,
  JlptLevel,
} from '../types';
import { getDefaultTargetConfig } from './jlptTarget';
import { DEFAULT_REMINDER_SESSIONS, normalizeReminderSessions } from './notifications';

export const FIREBASE_DB_URL =
  'https://stray-study-n3-default-rtdb.asia-southeast1.firebasedatabase.app';

export const FIXED_ACCOUNTS: Record<string, string> = {
  user1: 'U1',
  user2: 'U2',
};

const DATASET_PATHS: Record<DatasetKey, { learned: string; flashcard: string }> = {
  n2: {
    learned: 'kotoba_n2_sync/learned_by_user',
    flashcard: 'kotoba_n2_sync/flashcard_by_user',
  },
  n3: {
    learned: 'kotoba_n3_sync/learned_by_user',
    flashcard: 'kotoba_n3_sync/flashcard_by_user',
  },
  'n4-minna': {
    learned: 'kotoba_n4_sync/learned_by_user',
    flashcard: 'kotoba_n4_sync/flashcard_by_user',
  },
  'n4-egg': {
    learned: 'kotoba_n4_sync/learned_egg_by_user',
    flashcard: 'kotoba_n4_sync/flashcard_egg_by_user',
  },
};

const USER_KEY = 'strayApkCurrentUser';
const EXT_KEY_PREFIX = 'strayApkUserData_';
const LEARNED_KEY_PREFIX = 'strayApkLearned_';
const FC_KEY_PREFIX = 'strayApkFlashcard_';

export function getStoredUser(): string {
  try {
    return (
      localStorage.getItem(USER_KEY) ||
      localStorage.getItem('kotobaN3CurrentUser') ||
      localStorage.getItem('kotobaN2CurrentUser') ||
      ''
    );
  } catch {
    return '';
  }
}

export function setStoredUser(username: string): void {
  try {
    if (username) {
      localStorage.setItem(USER_KEY, username);
    } else {
      localStorage.removeItem(USER_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getAccountLabel(username: string): string {
  if (!username) return 'Tamu';
  return FIXED_ACCOUNTS[username] || username;
}

export function getDefaultUserData(level: JlptLevel = 'n2'): ApkUserData {
  return {
    targetJlpt: getDefaultTargetConfig(level),
    difficultWords: {},
    quizHistory: [],
    dailyLearned: {},
    studySecondsByDate: {},
    scheduleDone: {},
    settings: {
      theme: 'blue',
      reminderEnabled: false,
      reminderTime: '20:00',
      reminderSessions: DEFAULT_REMINDER_SESSIONS.map((s) => ({ ...s })),
      ttsRate: 1.0,
    },
    updatedAt: 0,
  };
}

function accUrl(username: string): string {
  return `${FIREBASE_DB_URL}/kotoba_n3_sync/accounts/${encodeURIComponent(username)}.json`;
}

export async function loginAccount(
  rawUsername: string,
  password: string,
  isPreset: boolean
): Promise<{ ok: boolean; username?: string; error?: string }> {
  const u = rawUsername.trim().toLowerCase();
  const pw = password.trim();
  if (!u || !pw) {
    return { ok: false, error: isPreset ? 'Masukkan password.' : 'Isi nama akun dan PIN.' };
  }
  if (!isPreset) {
    if (!/^[a-z0-9_]{3,16}$/.test(u)) {
      return { ok: false, error: 'Nama 3–16 karakter: huruf kecil, angka, atau _.' };
    }
    if (!/^\d{4,8}$/.test(pw)) {
      return { ok: false, error: 'PIN harus 4–8 angka.' };
    }
  }
  try {
    const r = await fetch(accUrl(u), { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const saved = await r.json();
    if (saved === null || String(saved) !== pw) {
      return {
        ok: false,
        error:
          saved === null
            ? isPreset
              ? 'Akun belum diaktifkan di database.'
              : 'Nama akun tidak ditemukan. Tekan Daftar untuk membuat baru.'
            : isPreset
              ? 'Username atau password salah.'
              : 'Nama atau PIN salah.',
      };
    }
    return { ok: true, username: u };
  } catch (err) {
    console.warn('Login failed:', err);
    return { ok: false, error: 'Tidak bisa terhubung ke server Firebase. Periksa internet.' };
  }
}

export async function registerAccount(
  rawUsername: string,
  pin: string
): Promise<{ ok: boolean; username?: string; error?: string }> {
  const u = rawUsername.trim().toLowerCase();
  const pw = pin.trim();
  if (!/^[a-z0-9_]{3,16}$/.test(u)) {
    return { ok: false, error: 'Nama 3–16 karakter: huruf kecil, angka, atau _.' };
  }
  if (u in FIXED_ACCOUNTS) {
    return { ok: false, error: 'Nama ini dicadangkan sistem. Pilih nama lain.' };
  }
  if (!/^\d{4,8}$/.test(pw)) {
    return { ok: false, error: 'PIN harus 4–8 angka.' };
  }
  try {
    const r = await fetch(accUrl(u), { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const saved = await r.json();
    if (saved !== null) {
      return { ok: false, error: 'Nama sudah dipakai. Pilih nama lain atau tekan Login.' };
    }
    const w = await fetch(accUrl(u), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pw),
    });
    if (!w.ok) throw new Error(`HTTP ${w.status}`);
    return { ok: true, username: u };
  } catch (err) {
    console.warn('Register failed:', err);
    return { ok: false, error: 'Gagal mendaftar ke Firebase. Periksa koneksi internet.' };
  }
}

/** Fetch only registered custom account names (excludes U1/U2). Uses ?shallow=true so PINs are never downloaded. */
export async function fetchAccountNames(): Promise<{
  ok: boolean;
  names: string[];
  error?: string;
}> {
  try {
    const r = await fetch(`${FIREBASE_DB_URL}/kotoba_n3_sync/accounts.json?shallow=true`, {
      cache: 'no-store',
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    if (!data || typeof data !== 'object') {
      return { ok: true, names: [] };
    }
    const names = Object.keys(data as Record<string, unknown>)
      .filter((k) => k && !(k in FIXED_ACCOUNTS))
      .sort((a, b) => a.localeCompare(b));
    return { ok: true, names };
  } catch (err) {
    console.warn('Fetch account names failed:', err);
    return {
      ok: false,
      names: [],
      error: 'Gagal memuat daftar nama akun. Periksa koneksi internet.',
    };
  }
}

/** Parse Firebase RTDB progress (handles both sparse boolean arrays and keyed boolean objects). */
export function normalizeRemoteProgress(value: unknown): Record<string, number[]> {
  const result: Record<string, number[]> = {};
  if (!value || typeof value !== 'object') return result;
  for (const [day, words] of Object.entries(value as Record<string, unknown>)) {
    if (!/^\d+$/.test(day) || !words || typeof words !== 'object') continue;
    const record = words as Record<string, unknown>;
    const nums = [
      ...new Set(
        Object.keys(record)
          .filter((no) => {
            if (!/^\d+$/.test(no)) return false;
            const v = record[no];
            return v === true || v === 1 || v === 'true';
          })
          .map(Number)
          .filter((n) => Number.isFinite(n) && n > 0)
      ),
    ].sort((a, b) => a - b);
    if (nums.length > 0) {
      result[day] = nums;
    }
  }
  return result;
}

/** Parse locally cached progress (Record<day, number[]>) while staying safe if raw Firebase shape is encountered. */
export function normalizeLocalProgress(value: unknown): Record<string, number[]> {
  const result: Record<string, number[]> = {};
  if (!value || typeof value !== 'object') return result;
  for (const [day, words] of Object.entries(value as Record<string, unknown>)) {
    if (!/^\d+$/.test(day) || !words || typeof words !== 'object') continue;
    if (Array.isArray(words)) {
      const hasBooleans = words.some((x) => typeof x === 'boolean');
      if (hasBooleans) {
        const remoteNums = normalizeRemoteProgress({ [day]: words })[day];
        if (remoteNums && remoteNums.length > 0) result[day] = remoteNums;
      } else {
        const nums = [
          ...new Set(
            words.filter(
              (x): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0
            )
          ),
        ].sort((a, b) => a - b);
        if (nums.length > 0) result[day] = nums;
      }
    } else {
      const remoteNums = normalizeRemoteProgress({ [day]: words })[day];
      if (remoteNums && remoteNums.length > 0) result[day] = remoteNums;
    }
  }
  return result;
}

export function loadLocalLearned(dataset: DatasetKey, username: string): Record<string, number[]> {
  try {
    const raw = localStorage.getItem(`${LEARNED_KEY_PREFIX}${dataset}_${username || 'guest'}`);
    if (!raw) return {};
    return normalizeLocalProgress(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveLocalLearned(
  dataset: DatasetKey,
  username: string,
  map: Record<string, number[]>
): void {
  try {
    localStorage.setItem(
      `${LEARNED_KEY_PREFIX}${dataset}_${username || 'guest'}`,
      JSON.stringify(map)
    );
  } catch {
    // ignore
  }
}

export async function fetchRemoteLearned(
  dataset: DatasetKey,
  username: string
): Promise<Record<string, number[]>> {
  if (!/^[a-z0-9_]{3,16}$/.test(username)) {
    return loadLocalLearned(dataset, username);
  }
  const url = `${FIREBASE_DB_URL}/${DATASET_PATHS[dataset].learned}/${username}.json`;
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const data = await r.json();
  const normalized = normalizeRemoteProgress(data);
  saveLocalLearned(dataset, username, normalized);
  return normalized;
}

export async function saveOneRemoteLearned(
  dataset: DatasetKey,
  username: string,
  day: number,
  no: number,
  isLearned: boolean
): Promise<void> {
  if (!/^[a-z0-9_]{3,16}$/.test(username)) return;
  const url = `${FIREBASE_DB_URL}/${DATASET_PATHS[dataset].learned}/${username}/${encodeURIComponent(
    String(day)
  )}/${encodeURIComponent(String(no))}.json`;
  const r = await fetch(url, {
    method: isLearned ? 'PUT' : 'DELETE',
    headers: isLearned ? { 'Content-Type': 'application/json' } : undefined,
    body: isLearned ? 'true' : undefined,
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
}

export function loadLocalFlashcard(
  dataset: DatasetKey,
  username: string
): Record<string, FlashcardProgressItem> {
  try {
    const raw = localStorage.getItem(`${FC_KEY_PREFIX}${dataset}_${username || 'guest'}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveLocalFlashcard(
  dataset: DatasetKey,
  username: string,
  map: Record<string, FlashcardProgressItem>
): void {
  try {
    localStorage.setItem(
      `${FC_KEY_PREFIX}${dataset}_${username || 'guest'}`,
      JSON.stringify(map)
    );
  } catch {
    // ignore
  }
}

export async function fetchAndMergeFlashcard(
  dataset: DatasetKey,
  username: string
): Promise<Record<string, FlashcardProgressItem>> {
  const local = loadLocalFlashcard(dataset, username);
  if (!/^[a-z0-9_]{3,16}$/.test(username)) return local;
  const url = `${FIREBASE_DB_URL}/${DATASET_PATHS[dataset].flashcard}/${username}.json`;
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const remote = ((await r.json()) || {}) as Record<string, FlashcardProgressItem>;
  const merged: Record<string, FlashcardProgressItem> = { ...remote };
  let needPush = false;
  for (const [k, a] of Object.entries(local)) {
    const b = remote[k];
    if (!b || (a?.lastReviewed || 0) > (b?.lastReviewed || 0)) {
      merged[k] = a;
      needPush = true;
    }
  }
  saveLocalFlashcard(dataset, username, merged);
  if (needPush) {
    await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(merged),
    }).catch(() => {});
  }
  return merged;
}

const fcTimers: Record<string, ReturnType<typeof setTimeout> | undefined> = {};

export function pushFlashcardDebounced(
  dataset: DatasetKey,
  username: string,
  map: Record<string, FlashcardProgressItem>
): void {
  saveLocalFlashcard(dataset, username, map);
  if (!/^[a-z0-9_]{3,16}$/.test(username)) return;
  const key = `${dataset}:${username}`;
  if (fcTimers[key]) clearTimeout(fcTimers[key]);
  const url = `${FIREBASE_DB_URL}/${DATASET_PATHS[dataset].flashcard}/${username}.json`;
  fcTimers[key] = setTimeout(() => {
    fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(map),
    }).catch((e) => console.warn('Flashcard sync pending:', e));
  }, 600);
}

// ==================== APK EXTENDED USER DATA ====================
export function loadLocalApkData(username: string): ApkUserData {
  try {
    const raw = localStorage.getItem(`${EXT_KEY_PREFIX}${username || 'guest'}`);
    if (!raw) return getDefaultUserData('n2');
    const parsed = JSON.parse(raw) as Partial<ApkUserData>;
    const def = getDefaultUserData('n2');
    return {
      targetJlpt: { ...def.targetJlpt, ...(parsed.targetJlpt || {}) },
      difficultWords: parsed.difficultWords || {},
      quizHistory: Array.isArray(parsed.quizHistory) ? parsed.quizHistory : [],
      dailyLearned: parsed.dailyLearned || {},
      studySecondsByDate:
        parsed.studySecondsByDate && typeof parsed.studySecondsByDate === 'object'
          ? parsed.studySecondsByDate
          : {},
      scheduleDone:
        parsed.scheduleDone && typeof parsed.scheduleDone === 'object'
          ? parsed.scheduleDone
          : {},
      settings: {
        ...def.settings,
        ...(parsed.settings || {}),
        reminderSessions: normalizeReminderSessions(parsed.settings?.reminderSessions),
      },
      updatedAt: Number(parsed.updatedAt || 0),
    };
  } catch {
    return getDefaultUserData('n2');
  }
}

export function saveLocalApkData(username: string, data: ApkUserData): void {
  try {
    localStorage.setItem(`${EXT_KEY_PREFIX}${username || 'guest'}`, JSON.stringify(data));
  } catch {
    // ignore
  }
}

export async function fetchAndMergeApkData(
  username: string
): Promise<{ data: ApkUserData; synced: boolean }> {
  const local = loadLocalApkData(username);
  if (!/^[a-z0-9_]{3,16}$/.test(username)) return { data: local, synced: false };
  const url = `${FIREBASE_DB_URL}/kotoba_n3_sync/apk_user_data/${encodeURIComponent(username)}.json`;
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) {
    if (r.status === 401 || r.status === 403) {
      console.warn(`APK user data permission denied (HTTP ${r.status}); keeping local data.`);
      return { data: local, synced: false };
    }
    throw new Error(`HTTP ${r.status}`);
  }
  const remote = (await r.json()) as Partial<ApkUserData> | null;
  if (!remote) {
    if (local.updatedAt > 0) {
      try {
        const w = await fetch(url, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(local),
        });
        if (!w.ok) return { data: local, synced: false };
      } catch {
        return { data: local, synced: false };
      }
    }
    return { data: local, synced: true };
  }

  // Merge safely so nothing is lost across devices
  const def = getDefaultUserData('n2');
  const mergedDifficult = { ...(remote.difficultWords || {}) };
  for (const [k, v] of Object.entries(local.difficultWords || {})) {
    if (!mergedDifficult[k] || v.updatedAt > mergedDifficult[k].updatedAt) {
      mergedDifficult[k] = v;
    }
  }
  const histMap = new Map<string, ApkUserData['quizHistory'][number]>();
  for (const h of [...(remote.quizHistory || []), ...(local.quizHistory || [])]) {
    if (h && h.id) histMap.set(h.id, h);
  }
  const mergedHistory = [...histMap.values()]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 100);

  const mergedDaily: Record<string, number> = { ...(remote.dailyLearned || {}) };
  for (const [day, count] of Object.entries(local.dailyLearned || {})) {
    mergedDaily[day] = Math.max(mergedDaily[day] || 0, count);
  }

  const mergedStudySec: Record<string, number> = { ...(remote.studySecondsByDate || {}) };
  for (const [day, sec] of Object.entries(local.studySecondsByDate || {})) {
    mergedStudySec[day] = Math.max(mergedStudySec[day] || 0, Number(sec) || 0);
  }

  const preferRemote = (remote.updatedAt || 0) >= (local.updatedAt || 0);
  const mergedScheduleDone: Record<string, boolean> = {
    ...(preferRemote ? local.scheduleDone || {} : remote.scheduleDone || {}),
    ...(preferRemote ? remote.scheduleDone || {} : local.scheduleDone || {}),
  };
  const chosenSettings = preferRemote
    ? { ...def.settings, ...(remote.settings || {}) }
    : { ...def.settings, ...(local.settings || {}) };
  const merged: ApkUserData = {
    targetJlpt: preferRemote
      ? { ...def.targetJlpt, ...(remote.targetJlpt || {}) }
      : { ...def.targetJlpt, ...(local.targetJlpt || {}) },
    difficultWords: mergedDifficult,
    quizHistory: mergedHistory,
    dailyLearned: mergedDaily,
    studySecondsByDate: mergedStudySec,
    scheduleDone: mergedScheduleDone,
    settings: {
      ...chosenSettings,
      reminderSessions: normalizeReminderSessions(chosenSettings.reminderSessions),
    },
    updatedAt: Math.max(remote.updatedAt || 0, local.updatedAt || 0),
  };

  saveLocalApkData(username, merged);
  try {
    const w = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(merged),
    });
    if (!w.ok) return { data: merged, synced: false };
  } catch {
    return { data: merged, synced: false };
  }
  return { data: merged, synced: true };
}

let apkTimer: ReturnType<typeof setTimeout> | undefined;

export function pushApkDataDebounced(username: string, data: ApkUserData): void {
  const stamped: ApkUserData = { ...data, updatedAt: Date.now() };
  saveLocalApkData(username, stamped);
  if (!/^[a-z0-9_]{3,16}$/.test(username)) return;
  if (apkTimer) clearTimeout(apkTimer);
  const url = `${FIREBASE_DB_URL}/kotoba_n3_sync/apk_user_data/${encodeURIComponent(username)}.json`;
  apkTimer = setTimeout(() => {
    fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(stamped),
    }).catch((e) => console.warn('APK extended sync pending:', e));
  }, 500);
}
