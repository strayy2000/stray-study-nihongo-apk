import type { FlashcardProgressItem, KotobaDataset, KotobaWord } from '../types';

export type SrsRating = 'ulang' | 'sulit' | 'baik' | 'mudah';

const MIN = 60000;
const DAY = 86400000;

export function getFlashcardKey(day: number, part: 1 | 2, no: number): string {
  return `${day}_${part}_${no}`;
}

export function getPartWords(dayWords: KotobaWord[], part: 1 | 2): KotobaWord[] {
  const cut = Math.ceil(dayWords.length / 2);
  return part === 1 ? dayWords.slice(0, cut) : dayWords.slice(cut);
}

export function formatSrsInterval(ms: number): string {
  const mins = Math.max(1, Math.round(ms / MIN));
  if (mins < 60) return `${mins}m`;
  const hrs = mins / 60;
  if (hrs < 24) return `${Math.round(hrs * 10) / 10}h`;
  return `${Math.round((hrs / 24) * 10) / 10}d`;
}

export function getRatingIntervalLabels(
  st: FlashcardProgressItem | null
): Record<SrsRating, string> {
  if (st && st.type === 'review') {
    const base = st.interval || DAY;
    return {
      ulang: formatSrsInterval(10 * MIN),
      sulit: formatSrsInterval(Math.max(DAY, base * 1.2)),
      baik: formatSrsInterval(Math.max(DAY, base * 2.5)),
      mudah: formatSrsInterval(Math.max(DAY, base * 3.25)),
    };
  }
  const hasTenMinStep = Boolean(st && st.type === 'learning' && st.interval >= 10 * MIN);
  return {
    ulang: formatSrsInterval(MIN),
    sulit: formatSrsInterval(6 * MIN),
    baik: formatSrsInterval(hasTenMinStep ? DAY : 10 * MIN),
    mudah: formatSrsInterval(4 * DAY),
  };
}

export function computeNextSrsState(
  old: FlashcardProgressItem | null,
  rating: SrsRating,
  now = Date.now()
): FlashcardProgressItem {
  let delay = MIN;
  let type: 'learning' | 'review' = 'learning';

  if (old && old.type === 'review') {
    const base = old.interval || DAY;
    if (rating === 'ulang') {
      delay = 10 * MIN;
      type = 'learning';
    } else if (rating === 'sulit') {
      delay = Math.max(DAY, base * 1.2);
      type = 'review';
    } else if (rating === 'baik') {
      delay = Math.max(DAY, base * 2.5);
      type = 'review';
    } else {
      delay = Math.max(DAY, base * 3.25);
      type = 'review';
    }
  } else {
    const hasLearningStep = Boolean(old && old.type === 'learning');
    if (rating === 'ulang') {
      delay = MIN;
      type = 'learning';
    } else if (rating === 'sulit') {
      delay = 6 * MIN;
      type = 'learning';
    } else if (rating === 'baik') {
      if (hasLearningStep && old!.interval >= 10 * MIN) {
        delay = DAY;
        type = 'review';
      } else {
        delay = 10 * MIN;
        type = 'learning';
      }
    } else {
      delay = 4 * DAY;
      type = 'review';
    }
  }

  return {
    type,
    due: now + delay,
    interval: delay,
    lastReviewed: now,
    reps: (old?.reps || 0) + 1,
    lastRating: rating,
  };
}

export function findNextDueIndex(
  words: KotobaWord[],
  progress: Record<string, FlashcardProgressItem>,
  day: number,
  part: 1 | 2,
  now = Date.now()
): number {
  if (!words.length) return -1;
  const unstudied = words.findIndex((w) => !progress[getFlashcardKey(day, part, w.no)]);
  if (unstudied >= 0) return unstudied;
  return words.findIndex((w) => {
    const st = progress[getFlashcardKey(day, part, w.no)];
    return Boolean(st && (!st.due || st.due <= now));
  });
}

export function countPartQueue(
  words: KotobaWord[],
  progress: Record<string, FlashcardProgressItem>,
  day: number,
  part: 1 | 2
): { newCount: number; learningCount: number; reviewCount: number } {
  let newCount = 0;
  let learningCount = 0;
  let reviewCount = 0;
  for (const w of words) {
    const st = progress[getFlashcardKey(day, part, w.no)];
    if (!st) newCount++;
    else if (st.type === 'learning') learningCount++;
    else if (st.type === 'review') reviewCount++;
  }
  return { newCount, learningCount, reviewCount };
}

export function countMasteredInDataset(
  data: KotobaDataset | null,
  progress: Record<string, FlashcardProgressItem>,
  onlyDay?: number
): { total: number; mastered: number; pct: number } {
  if (!data) return { total: 0, mastered: 0, pct: 0 };
  const dayKeys =
    onlyDay !== undefined
      ? [String(onlyDay)]
      : Object.keys(data.days).sort((a, b) => Number(a) - Number(b));
  let total = 0;
  let mastered = 0;
  for (const dk of dayKeys) {
    const words = data.days[dk] || [];
    const cut = Math.ceil(words.length / 2);
    const dn = Number(dk);
    total += words.length;
    words.forEach((w, idx) => {
      const part: 1 | 2 = idx < cut ? 1 : 2;
      const st = progress[getFlashcardKey(dn, part, w.no)];
      if (st && st.type === 'review') mastered++;
    });
  }
  return {
    total,
    mastered,
    pct: total > 0 ? Math.round((mastered / total) * 100) : 0,
  };
}

export function resetPartInProgress(
  progress: Record<string, FlashcardProgressItem>,
  day: number,
  part: 1 | 2
): Record<string, FlashcardProgressItem> {
  const prefix = `${day}_${part}_`;
  const next: Record<string, FlashcardProgressItem> = {};
  for (const [k, v] of Object.entries(progress)) {
    if (!k.startsWith(prefix)) next[k] = v;
  }
  return next;
}
