import type { KotobaWord, QuizQuestion } from '../types';

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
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
      const distractors = shuffle(
        pool.filter((p) => p.reading && p.reading !== w.reading)
      )
        .filter((p, i, arr) => arr.findIndex((x) => x.reading === p.reading) === i)
        .slice(0, 3)
        .map((p) => p.reading);
      const choices = shuffle([w.reading, ...distractors]);
      return {
        section: '問題1 漢字読み (Otomatis)',
        prompt: `Pilih cara baca yang tepat untuk <u>${w.word}</u>`,
        choices,
        answer: choices.indexOf(w.reading),
        translation: `Arti: ${w.meaning}`,
        explanation: `${w.word} dibaca ${w.reading} (${w.meaning}).`,
        word: { no: w.no, word: w.word, reading: w.reading, meaning: w.meaning },
        day: dayNum,
        isAuto: true,
      };
    }

    if (kind === 1) {
      // Word -> Meaning
      const distractors = shuffle(
        pool.filter((p) => p.meaning && p.meaning !== w.meaning)
      )
        .filter((p, i, arr) => arr.findIndex((x) => x.meaning === p.meaning) === i)
        .slice(0, 3)
        .map((p) => p.meaning);
      const choices = shuffle([w.meaning, ...distractors]);
      return {
        section: '問題2 意味 (Otomatis)',
        prompt: `Apa arti dari <u>${w.word}</u> (${w.reading})?`,
        choices,
        answer: choices.indexOf(w.meaning),
        translation: '',
        explanation: `${w.word} (${w.reading}) artinya: ${w.meaning}.`,
        word: { no: w.no, word: w.word, reading: w.reading, meaning: w.meaning },
        day: dayNum,
        isAuto: true,
      };
    }

    // Meaning -> Word
    const distractors = shuffle(
      pool.filter((p) => p.word && p.word !== w.word)
    )
      .filter((p, i, arr) => arr.findIndex((x) => x.word === p.word) === i)
      .slice(0, 3)
      .map((p) => p.word);
    const choices = shuffle([w.word, ...distractors]);
    return {
      section: '問題3 逆引き (Otomatis)',
      prompt: `Kata Jepang untuk “<b>${w.meaning}</b>” adalah…`,
      choices,
      answer: choices.indexOf(w.word),
      translation: '',
      explanation: `“${w.meaning}” adalah ${w.word} (${w.reading}).`,
      word: { no: w.no, word: w.word, reading: w.reading, meaning: w.meaning },
      day: dayNum,
      isAuto: true,
    };
  });
}
