/** Convert Bunpou `{reading}` furigana markup (漢字{かんじ}) to safe HTML ruby tags. */
export function renderBunpouMarkup(raw: string): string {
  if (!raw) return '';
  return String(raw).replace(/([一-龠々]+)\{([^}]+)\}/g, '<ruby>$1<rt>$2</rt></ruby>');
}

/** Strip <ruby>/<rt> and {furigana} tags to get plain Japanese text suitable for TTS or search. */
export function stripRubyToPlainJp(raw: string): string {
  if (!raw) return '';
  return String(raw)
    .replace(/<rt>[\s\S]*?<\/rt>/g, '')
    .replace(/<\/?ruby>/g, '')
    .replace(/([一-龠々]+)\{[^}]+\}/g, '$1')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripHtml(raw: string): string {
  if (!raw) return '';
  return String(raw).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

export function getDatasetLabel(dataset: string): string {
  switch (dataset) {
    case 'n4-minna':
      return 'N4 Minna';
    case 'n4-egg':
      return 'N4 Egg';
    case 'n3':
      return 'N3';
    case 'n2':
      return 'N2';
    default:
      return dataset.toUpperCase();
  }
}

export function formatDayName(dataset: string, dayNum: number): string {
  if (dataset === 'n4-minna') return `Bab ${dayNum + 25}`;
  return `Hari ${dayNum}`;
}

export function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
