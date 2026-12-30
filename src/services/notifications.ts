import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

const REMINDER_ID = 1001;

export async function syncDailyReminder(opts: {
  enabled: boolean;
  time: string; // "HH:MM"
  targetLevel: string;
  daysLeft: number;
  dailyGoal: number;
}): Promise<{ ok: boolean; message: string }> {
  const [hStr, mStr] = (opts.time || '20:00').split(':');
  const hour = Math.max(0, Math.min(23, Number(hStr) || 20));
  const minute = Math.max(0, Math.min(59, Number(mStr) || 0));

  if (!Capacitor.isNativePlatform()) {
    if (!opts.enabled) {
      return { ok: true, message: 'Pengingat harian dimatikan.' };
    }
    return {
      ok: true,
      message: `Disimpan (jam ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}). Notifikasi HP aktif otomatis di APK Android.`,
    };
  }

  try {
    await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] }).catch(() => {});
    if (!opts.enabled) {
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
      description: 'Notifikasi target harian JLPT Stray Study Nihongo',
      importance: 4,
      visibility: 1,
    }).catch(() => {});

    const body =
      opts.dailyGoal > 0
        ? `Target JLPT ${opts.targetLevel.toUpperCase()} (H-${opts.daysLeft}): yuk tuntaskan ${opts.dailyGoal} kata hari ini!`
        : `Waktunya review kosakata & bunpou JLPT ${opts.targetLevel.toUpperCase()}!`;

    await LocalNotifications.schedule({
      notifications: [
        {
          id: REMINDER_ID,
          channelId: 'jlpt-reminder',
          title: 'Target JLPT · Stray Study Nihongo',
          body,
          schedule: {
            on: { hour, minute },
            repeats: true,
            allowWhileIdle: true,
          },
        },
      ],
    });

    return {
      ok: true,
      message: `Pengingat aktif setiap hari pukul ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}.`,
    };
  } catch (err) {
    console.warn('LocalNotifications error:', err);
    return {
      ok: false,
      message: 'Gagal mengatur notifikasi di perangkat ini.',
    };
  }
}
