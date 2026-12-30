import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { ReminderSessionSlot } from '../types';

const ALL_NOTIFICATION_IDS = [1001, 1002, 1003, 1004];

export const PRESET_SESSIONS_1X: ReminderSessionSlot[] = [
  { id: 'utama', label: 'Langsung', enabled: true, time: '20:00', words: 50 },
];

export const PRESET_SESSIONS_2X: ReminderSessionSlot[] = [
  { id: 'pagi', label: 'Pagi', enabled: true, time: '07:00', words: 25 },
  { id: 'malam', label: 'Malam', enabled: true, time: '20:00', words: 25 },
];

export const PRESET_SESSIONS_3X: ReminderSessionSlot[] = [
  { id: 'pagi', label: 'Pagi', enabled: true, time: '07:00', words: 20 },
  { id: 'siang', label: 'Siang', enabled: true, time: '12:30', words: 10 },
  { id: 'malam', label: 'Malam', enabled: true, time: '20:00', words: 20 },
];

export const DEFAULT_REMINDER_SESSIONS: ReminderSessionSlot[] = PRESET_SESSIONS_3X;

export const EXTRA_SESSION_CANDIDATES: ReminderSessionSlot[] = [
  { id: 'pagi', label: 'Pagi', enabled: true, time: '07:00', words: 10 },
  { id: 'siang', label: 'Siang', enabled: true, time: '12:30', words: 10 },
  { id: 'sore', label: 'Sore', enabled: true, time: '16:00', words: 10 },
  { id: 'malam', label: 'Malam', enabled: true, time: '20:00', words: 10 },
];

function parseTime(time: string, fallback: string): { hour: number; minute: number; text: string } {
  const [hStr, mStr] = (time || fallback).split(':');
  const hour = Number(hStr);
  const minute = Number(mStr);
  const safeH = Number.isFinite(hour) ? Math.max(0, Math.min(23, Math.floor(hour))) : Number(fallback.split(':')[0]);
  const safeM = Number.isFinite(minute) ? Math.max(0, Math.min(59, Math.floor(minute))) : Number(fallback.split(':')[1]);
  return {
    hour: safeH,
    minute: safeM,
    text: `${String(safeH).padStart(2, '0')}:${String(safeM).padStart(2, '0')}`,
  };
}

/**
 * Normalize 1..4 user-defined daily reminder/study sessions.
 * Preserves the user's chosen count instead of forcing 3 sessions.
 */
export function normalizeReminderSessions(
  sessions?: Partial<ReminderSessionSlot>[]
): ReminderSessionSlot[] {
  if (!Array.isArray(sessions) || sessions.length === 0) {
    return DEFAULT_REMINDER_SESSIONS.map((s) => ({ ...s }));
  }

  const seen = new Set<string>();
  const normalized: ReminderSessionSlot[] = [];
  for (let i = 0; i < sessions.length && normalized.length < 4; i++) {
    const raw = sessions[i];
    if (!raw || typeof raw !== 'object') continue;
    let id = String(raw.id || `sesi${i + 1}`)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '');
    if (!id) id = `sesi${i + 1}`;
    if (seen.has(id)) id = `${id}_${i + 1}`;
    seen.add(id);

    const labelRaw = String(raw.label || '').trim();
    const label = labelRaw || (id === 'utama' ? 'Langsung' : `Sesi ${normalized.length + 1}`);
    const defaultTime =
      id === 'pagi' ? '07:00' : id === 'siang' ? '12:30' : id === 'sore' ? '16:00' : '20:00';
    const time = parseTime(raw.time || defaultTime, defaultTime).text;
    const rawWords = Number(raw.words);
    const words =
      Number.isFinite(rawWords) && rawWords >= 5 && rawWords <= 100
        ? Math.round(rawWords)
        : 20;

    normalized.push({
      id,
      label,
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
      time,
      words,
    });
  }

  return normalized.length > 0
    ? normalized
    : DEFAULT_REMINDER_SESSIONS.map((s) => ({ ...s }));
}

function getSlotEmoji(id: string): string {
  if (id === 'pagi') return '🌅';
  if (id === 'siang') return '☀️';
  if (id === 'sore') return '🌇';
  if (id === 'malam') return '🌙';
  return '📘';
}

function buildSessionNotification(
  slot: ReminderSessionSlot,
  activeCount: number,
  targetLevel: string,
  daysLeft: number
): { title: string; body: string } {
  const lv = targetLevel.toUpperCase();
  if (activeCount === 1) {
    return {
      title: `🎯 Target Harian · JLPT ${lv}`,
      body: `Yuk tuntaskan ${slot.words} kosakata JLPT ${lv} hari ini! (H-${daysLeft})`,
    };
  }
  const icon = getSlotEmoji(slot.id);
  return {
    title: `${icon} Sesi ${slot.label} · JLPT ${lv}`,
    body: `Target sesi ${slot.label.toLowerCase()}: hafalkan ${slot.words} kosakata JLPT ${lv}! (H-${daysLeft})`,
  };
}

export async function syncDailyReminder(opts: {
  enabled: boolean;
  time: string; // "HH:MM" (legacy fallback)
  sessions?: ReminderSessionSlot[];
  targetLevel: string;
  daysLeft: number;
  dailyGoal: number;
}): Promise<{ ok: boolean; message: string }> {
  const slots = normalizeReminderSessions(opts.sessions);
  const activeSlots = slots.filter((s) => s.enabled);

  if (!Capacitor.isNativePlatform()) {
    if (!opts.enabled || activeSlots.length === 0) {
      return { ok: true, message: 'Pengingat harian dimatikan.' };
    }
    const summary = activeSlots
      .map((s) => `${s.label} ${s.time} (${s.words} kata)`)
      .join(', ');
    return {
      ok: true,
      message: `Aktif ${activeSlots.length} sesi: ${summary}. Notifikasi HP berjalan otomatis di APK Android.`,
    };
  }

  try {
    await LocalNotifications.cancel({
      notifications: ALL_NOTIFICATION_IDS.map((id) => ({ id })),
    }).catch(() => {});

    if (!opts.enabled || activeSlots.length === 0) {
      return { ok: true, message: 'Pengingat harian dimatikan.' };
    }

    const perm = await LocalNotifications.checkPermissions();
    let display = perm.display;
    if (display !== 'granted') {
      const req = await LocalNotifications.requestPermissions();
      display = req.display;
    }
    if (display !== 'granted') {
      return {
        ok: false,
        message: 'Izin notifikasi belum diberikan. Aktifkan di Pengaturan HP.',
      };
    }

    await LocalNotifications.createChannel({
      id: 'jlpt-reminder',
      name: 'Pengingat Belajar JLPT',
      description: 'Notifikasi jadwal harian JLPT Stray Study Nihongo',
      importance: 4,
      visibility: 1,
    }).catch(() => {});

    const notifications = activeSlots.map((slot, idx) => {
      const t = parseTime(slot.time, '20:00');
      const copy = buildSessionNotification(slot, activeSlots.length, opts.targetLevel, opts.daysLeft);
      return {
        id: ALL_NOTIFICATION_IDS[idx] || 1001 + idx,
        channelId: 'jlpt-reminder',
        title: copy.title,
        body: copy.body,
        schedule: {
          on: { hour: t.hour, minute: t.minute },
          repeats: true,
          allowWhileIdle: true,
        },
      };
    });

    await LocalNotifications.schedule({ notifications });

    const summary = activeSlots
      .map((s) => `${s.label} ${s.time} (${s.words})`)
      .join(' · ');
    return {
      ok: true,
      message: `Pengingat aktif (${activeSlots.length} sesi): ${summary}.`,
    };
  } catch (err) {
    console.warn('LocalNotifications error:', err);
    return {
      ok: false,
      message: 'Gagal mengatur notifikasi di perangkat ini.',
    };
  }
}
