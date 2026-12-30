import type { JlptLevel, KotobaWord, QuizChoiceDetail, QuizQuestion } from '../types';
import { stripHtml } from '../utils/format';

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Render choice text safely and underline the target word in 用法 (usage) questions,
 * matching website `fmtChoice()`.
 */
export function formatChoiceMarkup(q: QuizQuestion, choice: string): string {
  let s = escapeHtml(choice);
  if (q.section && q.section.includes('用法')) {
    const fallbackWord =
      q.word && q.word.word ? String(q.word.word).replace(/（する）|する$|な$/g, '') : '';
    const forms = Array.isArray(q.underline)
      ? q.underline
      : q.underline
        ? [q.underline]
        : fallbackWord
          ? [fallbackWord]
          : [];
    for (const f of forms) {
      const escapedForm = escapeHtml(f);
      if (escapedForm && s.includes(escapedForm)) {
        s = s.split(escapedForm).join(`<u>${escapedForm}</u>`);
        break;
      }
    }
  }
  return s;
}

export interface KotobaSectionMeta {
  title: string;
  instruction: string;
}

export function getKotobaSectionMeta(
  section: string | undefined,
  level?: JlptLevel
): KotobaSectionMeta {
  const sec = section || '問題';
  if (sec.includes('Otomatis')) {
    if (sec.includes('漢字読み')) {
      return {
        title: sec,
        instruction: 'Pilih cara baca hiragana yang paling tepat untuk kata bergaris bawah.',
      };
    }
    if (sec.includes('意味')) {
      return {
        title: sec,
        instruction: 'Pilih arti bahasa Indonesia yang paling tepat.',
      };
    }
    return {
      title: sec,
      instruction: 'Pilih kosakata bahasa Jepang yang sesuai dengan arti yang diminta.',
    };
  }

  if (level === 'n4') {
    const n4Map: Array<[string, string, string]> = [
      [
        '漢字読み',
        'もんだい1 漢字読み（Bacaan Kanji）',
        '＿＿＿の　ことばは　ひらがなで　どう　かきますか。A・B・C・Dから　いちばん　いい　ものを　ひとつ　えらんで　ください。',
      ],
      [
        '表記',
        'もんだい2 表記（Penulisan Kanji）',
        '＿＿＿の　ことばは　どう　かきますか。A・B・C・Dから　いちばん　いい　ものを　ひとつ　えらんで　ください。',
      ],
      [
        '文脈規定',
        'もんだい3 文脈規定（Penentuan Makna Berdasarkan Konteks）',
        '（　　　）に　なにを　いれますか。A・B・C・Dから　いちばん　いい　ものを　ひとつ　えらんで　ください。',
      ],
      [
        '言い換え類義',
        'もんだい4 言い換え類義（Sinonim / Parafrase）',
        '＿＿＿の　ぶんと　だいたい　おなじ　いみの　ぶんが　あります。A・B・C・Dから　いちばん　いい　ものを　ひとつ　えらんで　ください。',
      ],
      [
        '用法',
        'もんだい5 用法（Penggunaan）',
        'つぎの　ことばの　つかいかたで　いちばん　いい　ものを　A・B・C・Dから　ひとつ　えらんで　ください。',
      ],
    ];
    const hit = n4Map.find(([key]) => sec.includes(key));
    if (hit) return { title: hit[1], instruction: hit[2] };
  }

  if (level === 'n2') {
    const n2Map: Array<[string, string, string]> = [
      [
        '漢字読み',
        '問題1 漢字読み（Bacaan Kanji）',
        '＿＿＿の言葉の読み方として最もよいものを、A・B・C・Dから一つ選びなさい。',
      ],
      [
        '表記',
        '問題2 表記（Penulisan Kanji）',
        '＿＿＿の言葉を漢字で書くとき、最もよいものを、A・B・C・Dから一つ選びなさい。',
      ],
      [
        '語形成',
        '問題3 語形成（Pembentukan Kata）',
        '（　　　）に入れるのに最もよいものを、A・B・C・Dから一つ選びなさい。',
      ],
      [
        '文脈規定',
        '問題4 文脈規定（Penentuan Makna Berdasarkan Konteks）',
        '（　　　）に入れるのに最もよいものを、A・B・C・Dから一つ選びなさい。',
      ],
      [
        '言い換え類義',
        '問題5 言い換え類義（Sinonim / Parafrase）',
        '＿＿＿の言葉に意味が最も近いものを、A・B・C・Dから一つ選びなさい。',
      ],
      [
        '用法',
        '問題6 用法（Penggunaan）',
        '次の言葉の使い方として最もよいものを、A・B・C・Dから一つ選びなさい。',
      ],
    ];
    const hit = n2Map.find(([key]) => sec.includes(key));
    if (hit) return { title: hit[1], instruction: hit[2] };
  }

  // N3 & general fallback
  const n3Map: Array<[string, string, string]> = [
    [
      '漢字読み',
      '問題1 漢字読み（Bacaan Kanji）',
      '＿＿＿の言葉の読み方として最もよいものを、A・B・C・Dから一つ選びなさい。',
    ],
    [
      '表記',
      '問題2 表記（Penulisan Kanji）',
      '＿＿＿の言葉を漢字で書くとき、最もよいものを、A・B・C・Dから一つ選びなさい。',
    ],
    [
      '語形成',
      '問題3 語形成（Pembentukan Kata）',
      '（　　　）に入れるのに最もよいものを、A・B・C・Dから一つ選びなさい。',
    ],
    [
      '文脈規定',
      '問題3 文脈規定（Penentuan Makna Berdasarkan Konteks）',
      '（　　　）に入れるのに最もよいものを、A・B・C・Dから一つ選びなさい。',
    ],
    [
      '言い換え類義',
      '問題4 言い換え類義（Sinonim / Parafrase）',
      '＿＿＿に意味が最も近いものを、A・B・C・Dから一つ選びなさい。',
    ],
    [
      '用法',
      '問題5 用法（Penggunaan）',
      '次の言葉の使い方として最もよいものを、A・B・C・Dから一つ選びなさい。',
    ],
  ];
  const hit = n3Map.find(([key]) => sec.includes(key));
  if (hit) return { title: hit[1], instruction: hit[2] };
  return { title: sec, instruction: '' };
}

function resolveChoiceItem(
  q: QuizQuestion,
  index: number,
  dayWords: KotobaWord[],
  allWords: KotobaWord[]
): QuizChoiceDetail | null {
  if (q.choiceDetails && q.choiceDetails[index]) return q.choiceDetails[index];
  const value = String(q.choices[index] ?? '').trim();
  const underlined = (String(q.prompt || '').match(/<u[^>]*>(.*?)<\/u>/i) || [])[1] || '';
  const pools = dayWords.length > 0 ? [dayWords, allWords] : [allWords];

  for (const pool of pools) {
    const exactWord = pool.find((y) => String(y.word || '').trim() === value);
    if (exactWord) return exactWord;
    const exactReading = pool.find((y) =>
      String(y.reading || '')
        .split(/[\/、・]/)
        .map((x) => x.trim())
        .includes(value)
    );
    if (exactReading && q.section?.includes('漢字読み')) return exactReading;
    if (q.section?.includes('漢字読み') && index === q.answer && underlined) {
      const targetHit = pool.find((y) => String(y.word || '').trim() === underlined.trim());
      if (targetHit) return targetHit;
    }
    if (exactReading) return exactReading;
  }
  return null;
}

export interface KotobaExplanationResult {
  answerHtml: string;
  detailNote: string;
  translationText: string;
  wrongItems: Array<{ letter: string; text: string }>;
  tipsText: string;
  shortSummary: string;
}

const JP_BOILERPLATE_RE = /この文脈では|意味・働き|という意味です|は「/;

/**
 * Build full 4-section JLPT explanation matching the source website's `finishExam()`.
 */
export function buildKotobaExplanation(
  q: QuizQuestion,
  dayWords: KotobaWord[],
  allWords: KotobaWord[]
): KotobaExplanationResult {
  const sec = String(q.section || '');
  const answerLetter = String.fromCharCode(65 + q.answer);
  const correctItem = resolveChoiceItem(q, q.answer, dayWords, allWords);
  const rawChoice = q.choices[q.answer] || '';

  let answerHtml: string;
  if (q.answerSummary) {
    const trimmedSummary = q.answerSummary.trim();
    const hasLetter = /^[A-D]\.\s/.test(trimmedSummary);
    answerHtml = hasLetter
      ? escapeHtml(trimmedSummary)
      : `${answerLetter}. ${escapeHtml(trimmedSummary)}`;
  } else if (sec.includes('漢字読み')) {
    const target =
      (String(q.prompt || '').match(/<u[^>]*>(.*?)<\/u>/i) || [])[1] ||
      correctItem?.word ||
      q.word?.word ||
      '';
    const meaning = correctItem?.meaning || q.word?.meaning || '—';
    answerHtml = `${answerLetter}. ${escapeHtml(rawChoice)}${target ? ` (${escapeHtml(target)})` : ''} artinya “${escapeHtml(meaning)}”.`;
  } else if (sec.includes('語形成')) {
    const w = q.formedWord || q.word || correctItem;
    answerHtml = `${answerLetter}. ${escapeHtml(rawChoice)}${
      w
        ? ` → <b>${escapeHtml(w.word || '')}</b>（${escapeHtml(w.reading || '—')}） artinya “${escapeHtml(w.meaning || '—')}”.`
        : ''
    }`;
  } else if (sec.includes('用法')) {
    const choiceMeaning =
      (q.choiceTranslations && q.choiceTranslations[q.answer]) || q.answerTranslation || '';
    answerHtml = `${answerLetter}. ${formatChoiceMarkup(q, rawChoice)}${
      choiceMeaning ? `<br><span class="text-muted">Artinya: “${escapeHtml(choiceMeaning)}”</span>` : ''
    }`;
  } else if (sec.includes('言い換え類義')) {
    const item = correctItem || q.word;
    if (item && (item.word || item.reading || item.meaning)) {
      const w = item.word || rawChoice;
      const r = item.reading ? `（${escapeHtml(item.reading)}）` : '';
      answerHtml = `${answerLetter}. ${escapeHtml(w)}${r} artinya “${escapeHtml(item.meaning || '—')}”.`;
    } else {
      answerHtml = `${answerLetter}. ${escapeHtml(rawChoice)}`;
    }
  } else if (correctItem) {
    answerHtml = `${answerLetter}. ${escapeHtml(correctItem.word || rawChoice)}（${escapeHtml(correctItem.reading || '—')}） artinya “${escapeHtml(correctItem.meaning || '—')}”.`;
  } else if (q.word && sec.includes('逆引き')) {
    answerHtml = `${answerLetter}. ${escapeHtml(rawChoice)}（${escapeHtml(q.word.reading || '—')}） artinya “${escapeHtml(q.word.meaning || '—')}”.`;
  } else {
    answerHtml = `${answerLetter}. ${escapeHtml(rawChoice)}`;
  }

  const rawDetail = String(q.detailExplanation || q.explain || q.explanation || '').trim();
  const rawTips = String(q.tips || '').trim();

  let tipsText = rawTips;
  let detailNote = rawDetail;
  if (!tipsText && rawDetail) {
    tipsText = rawDetail;
    detailNote = '';
  } else if (detailNote && tipsText && detailNote === tipsText) {
    detailNote = '';
  }

  const translationText = String(q.translation || '').trim();

  const wrongItems: Array<{ letter: string; text: string }> = [];
  q.choices.forEach((choiceText, j) => {
    if (j === q.answer) return;
    const letter = String.fromCharCode(65 + j);
    const saved =
      (q.wrongReasons && q.wrongReasons[String(j)]) ||
      (q.distractorExplanations && q.distractorExplanations[String(j)]);
    const item = resolveChoiceItem(q, j, dayWords, allWords);

    let text = '';
    if (saved && !JP_BOILERPLATE_RE.test(saved)) {
      text = saved.trim();
    } else if (sec.includes('用法')) {
      const choiceTr = q.choiceTranslations?.[j];
      text = choiceTr
        ? `${choiceText} (“${choiceTr}”) — tidak sesuai dengan penggunaan kata dalam kalimat.`
        : `${choiceText} — pilihan ini tidak sesuai dengan penggunaan kata dalam kalimat.`;
    } else if (item) {
      const itemLabel = `${item.word || choiceText}（${item.reading || '—'}）`;
      const meaning = item.meaning || 'arti tidak tersedia';
      const contextReason = sec.includes('漢字読み')
        ? 'Bacaan ini tidak sesuai dengan kanji yang ditanyakan.'
        : sec.includes('語形成')
          ? 'Imbuhan ini tidak membentuk kata yang tepat dalam konteks kalimat.'
          : sec.includes('意味')
            ? 'Bukan arti dari kata yang ditanyakan.'
            : 'Maknanya tidak sesuai dengan konteks kalimat.';
      text = `${itemLabel} berarti “${meaning}”. ${contextReason}`;
    } else {
      text = `${choiceText} — tidak sesuai dengan jawaban yang diminta pada soal ini.`;
    }
    wrongItems.push({ letter, text });
  });

  const shortSummary =
    String(q.explain || q.detailExplanation || q.explanation || '').trim() ||
    stripHtml(answerHtml);

  return {
    answerHtml,
    detailNote,
    translationText,
    wrongItems,
    tipsText,
    shortSummary,
  };
}

/**
 * Generate varied multiple-choice questions from a vocabulary list
 * (used for Days without hand-crafted exams AND for the Kata Sulit quiz).
 */
export function buildAutoQuiz(
  targetWords: KotobaWord[],
  poolWords: KotobaWord[],
  maxQuestions = 20,
  dayNum?: number
): QuizQuestion[] {
  if (!targetWords.length) return [];
  const pool = poolWords.length >= 4 ? poolWords : targetWords;
  const chosen = shuffle(targetWords).slice(0, Math.min(maxQuestions, targetWords.length));

  return chosen.map((w, idx) => {
    const hasKanji = w.word !== w.reading && /[一-龠々]/.test(w.word);
    const kind = hasKanji ? idx % 3 : idx % 2 === 0 ? 1 : 2;

    if (kind === 0) {
      // Kanji -> Reading
      const distractorWords = shuffle(
        pool.filter((p) => p.reading && p.reading !== w.reading)
      )
        .filter((p, i, arr) => arr.findIndex((x) => x.reading === p.reading) === i)
        .slice(0, 3);
      const choiceWords = shuffle([w, ...distractorWords]);
      const choices = choiceWords.map((cw) => cw.reading);
      const answer = choiceWords.findIndex((cw) => cw === w);
      const wrongReasons: Record<string, string> = {};
      choiceWords.forEach((cw, ci) => {
        if (ci !== answer) {
          wrongReasons[String(ci)] = `${cw.word}（${cw.reading}） berarti “${cw.meaning}”, bukan bacaan untuk ${w.word}.`;
        }
      });
      return {
        section: '問題1 漢字読み (Otomatis)',
        prompt: `Pilih cara baca yang tepat untuk <u>${w.word}</u>`,
        choices,
        answer,
        translation: `Arti: ${w.meaning}`,
        explain: `${w.word} dibaca ${w.reading} (${w.meaning}).`,
        detailExplanation: `Cara baca yang benar untuk ${w.word} adalah ${w.reading}.`,
        tips: `Hafalkan pasangan kanji, cara baca, dan arti: ${w.word}（${w.reading}）= ${w.meaning}.`,
        wrongReasons,
        choiceDetails: choiceWords.map((cw) => ({
          no: cw.no,
          word: cw.word,
          reading: cw.reading,
          meaning: cw.meaning,
        })),
        word: { no: w.no, word: w.word, reading: w.reading, meaning: w.meaning },
        day: dayNum,
        isAuto: true,
      };
    }

    if (kind === 1) {
      // Word -> Meaning
      const distractorWords = shuffle(
        pool.filter((p) => p.meaning && p.meaning !== w.meaning)
      )
        .filter((p, i, arr) => arr.findIndex((x) => x.meaning === p.meaning) === i)
        .slice(0, 3);
      const choiceWords = shuffle([w, ...distractorWords]);
      const choices = choiceWords.map((cw) => cw.meaning);
      const answer = choiceWords.findIndex((cw) => cw === w);
      const wrongReasons: Record<string, string> = {};
      choiceWords.forEach((cw, ci) => {
        if (ci !== answer) {
          wrongReasons[String(ci)] = `“${cw.meaning}” adalah arti dari ${cw.word}（${cw.reading}）, bukan ${w.word}.`;
        }
      });
      return {
        section: '問題2 意味 (Otomatis)',
        prompt: `Apa arti dari <u>${w.word}</u> (${w.reading})?`,
        choices,
        answer,
        explain: `${w.word} (${w.reading}) artinya: ${w.meaning}.`,
        detailExplanation: `Kosakata ${w.word}（${w.reading}） memiliki makna “${w.meaning}”.`,
        tips: `Coba ucapkan ${w.word}（${w.reading}） bersama artinya (${w.meaning}) atau cek contoh kalimat di Flashcard.`,
        wrongReasons,
        choiceDetails: choiceWords.map((cw) => ({
          no: cw.no,
          word: cw.word,
          reading: cw.reading,
          meaning: cw.meaning,
        })),
        word: { no: w.no, word: w.word, reading: w.reading, meaning: w.meaning },
        day: dayNum,
        isAuto: true,
      };
    }

    // Meaning -> Word
    const distractorWords = shuffle(
      pool.filter((p) => p.word && p.word !== w.word)
    )
      .filter((p, i, arr) => arr.findIndex((x) => x.word === p.word) === i)
      .slice(0, 3);
    const choiceWords = shuffle([w, ...distractorWords]);
    const choices = choiceWords.map((cw) => cw.word);
    const answer = choiceWords.findIndex((cw) => cw === w);
    const wrongReasons: Record<string, string> = {};
    choiceWords.forEach((cw, ci) => {
      if (ci !== answer) {
        wrongReasons[String(ci)] = `${cw.word}（${cw.reading}） berarti “${cw.meaning}”, bukan “${w.meaning}”.`;
      }
    });
    return {
      section: '問題3 逆引き (Otomatis)',
      prompt: `Kata Jepang untuk “<b>${w.meaning}</b>” adalah…`,
      choices,
      answer,
      explain: `“${w.meaning}” adalah ${w.word} (${w.reading}).`,
      detailExplanation: `Padanan Jepang yang tepat untuk “${w.meaning}” adalah ${w.word}（${w.reading}）.`,
      tips: `Latih mengingat aktif dari arti Indonesia (“${w.meaning}”) kembali ke kata Jepang (${w.word}・${w.reading}).`,
      wrongReasons,
      choiceDetails: choiceWords.map((cw) => ({
        no: cw.no,
        word: cw.word,
        reading: cw.reading,
        meaning: cw.meaning,
      })),
      word: { no: w.no, word: w.word, reading: w.reading, meaning: w.meaning },
      day: dayNum,
      isAuto: true,
    };
  });
}
