import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'source-web');
const OUT = path.join(ROOT, 'public', 'data');

fs.mkdirSync(OUT, { recursive: true });

function getScripts(html) {
  return [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
}

/**
 * Extract the balanced JS literal expression assigned to a variable declaration
 * (handles nested {}, [], strings, escapes, template literals, and comments).
 */
function extractAssignedExpr(code, startSearchIdx) {
  let i = startSearchIdx;
  while (i < code.length && /\s/.test(code[i])) i++;
  const opener = code[i];
  if (opener !== '{' && opener !== '[') {
    throw new Error(`Expected '{' or '[' at index ${i}, got ${JSON.stringify(code.slice(i, i + 30))}`);
  }
  const stack = [opener === '{' ? '}' : ']'];
  i++;
  while (i < code.length && stack.length > 0) {
    const ch = code[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      const q = ch;
      i++;
      while (i < code.length) {
        if (code[i] === '\\') {
          i += 2;
          continue;
        }
        if (code[i] === q) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '/' && code[i + 1] === '/') {
      while (i < code.length && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (ch === '{') stack.push('}');
    else if (ch === '[') stack.push(']');
    else if (ch === '}' || ch === ']') {
      const expected = stack.pop();
      if (ch !== expected) {
        throw new Error(`Mismatched delimiter at ${i}: got ${ch}, expected ${expected}`);
      }
    }
    i++;
  }
  return code.slice(startSearchIdx, i).trim();
}

function evalVar(code, varName) {
  const re = new RegExp(`(?:^|[;\\n])\\s*(?:const|let|var)\\s+${varName}\\s*=`);
  const m = re.exec(code);
  if (!m) return undefined;
  const exprStart = m.index + m[0].length;
  const expr = extractAssignedExpr(code, exprStart);
  return vm.runInNewContext(`(${expr})`, {
    k: (base, reading) => `${base}{${reading}}`,
  });
}

function evalInlineQuizFromMakeQuestions(code, dayNum) {
  const re = new RegExp(`if\\s*\\(\\s*d\\s*===\\s*${dayNum}\\s*\\)\\s*\\{\\s*(?:const|let|var)\\s+qs\\s*=`);
  const m = re.exec(code);
  if (!m) return undefined;
  const expr = extractAssignedExpr(code, m.index + m[0].length);
  return vm.runInNewContext(`(${expr})`, {});
}

function mergeKotobaDataset(dayData, flashcardSamples) {
  const fcMap = new Map();
  for (const item of flashcardSamples || []) {
    fcMap.set(`${item.day}:${item.word}`, item.examples || []);
  }
  const days = {};
  let totalWords = 0;
  let matchedExamples = 0;
  const sortedDays = Object.keys(dayData).sort((a, b) => Number(a) - Number(b));
  for (const d of sortedDays) {
    days[d] = dayData[d].map((w) => {
      const examples = fcMap.get(`${Number(d)}:${w.word}`) || [];
      if (examples.length > 0) matchedExamples++;
      totalWords++;
      return {
        no: Number(w.no),
        word: String(w.word),
        reading: String(w.reading || ''),
        meaning: String(w.meaning || ''),
        examples,
      };
    });
  }
  return { days, totalWords, matchedExamples };
}

function extractQuizzes(s0, maxDay) {
  const quizzes = {};
  for (let d = 1; d <= maxDay; d++) {
    let q = evalVar(s0, `day${d}Questions`);
    if (!q) q = evalInlineQuizFromMakeQuestions(s0, d);
    if (Array.isArray(q) && q.length > 0) {
      quizzes[String(d)] = q;
    }
  }
  const mixRaw = evalVar(s0, 'mixQuestions') || {};
  const mixQuizzes = {};
  for (const [k, v] of Object.entries(mixRaw)) {
    if (Array.isArray(v) && v.length > 0) mixQuizzes[k] = v;
  }
  return { quizzes, mixQuizzes };
}

function evalObjectAfterAnchor(code, anchorRe, varName) {
  const anchor = anchorRe.exec(code);
  if (!anchor) return undefined;
  const sub = code.slice(anchor.index);
  const re = new RegExp(`(?:^|[;\\n{\\s])(?:const|let|var)\\s+${varName}\\s*=`);
  const m = re.exec(sub);
  if (!m) return undefined;
  const expr = extractAssignedExpr(sub, m.index + m[0].length);
  return vm.runInNewContext(`(${expr})`, {});
}

const KANJI_TIPS = {
  奥: 'Ingat 奥（おく）sebagai bagian yang jauh di dalam atau paling belakang ruangan.',
  薬: 'Perhatikan 艹 di bagian atas 薬 yang berkaitan dengan tumbuhan. Ingat 薬（くすり）= obat.',
  穴: 'Bentuk 穴 menyerupai ruang di bawah atap. Ingat 穴（あな）= lubang.',
  池: 'Kanji 池 memiliki 氵 yang berkaitan dengan air. Ingat 池（いけ）= kolam.',
  雲: 'Pada kanji 雲 terdapat 雨 (hujan) di bagian atas. Ingat 雲（くも）= awan.',
  箱: 'Kanji 箱 memiliki 竹 (bambu) di bagian atas. Ingat 箱（はこ）= kotak.',
};

function normalizeM5Key(value) {
  return String(value ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/[「」『』【】]/g, '')
    .replace(/の使い方として最もよいものを選びなさい。?/g, '')
    .replace(/\s+/g, '')
    .trim();
}

function cleanPromptText(raw) {
  return String(raw || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

function normalizeDictKeys(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    out[k] = v;
    out[cleanPromptText(k)] = v;
  }
  return out;
}

function extractKotobaHelpers(scripts) {
  const joined = scripts.join('\n');
  return {
    day1Mondai5Guide: evalVar(joined, 'day1Mondai5Guide') || {},
    mondai4Detailed: normalizeDictKeys(evalVar(joined, 'mondai4Detailed') || {}),
    mondai4Translations: normalizeDictKeys(evalVar(joined, 'mondai4Translations') || {}),
    tqDict: normalizeDictKeys(
      evalObjectAfterAnchor(joined, /function\s+translateQuestion\s*\(/, 'dict') || {}
    ),
    day2Explanations: normalizeDictKeys(
      evalObjectAfterAnchor(joined, /function\s+day2ExplanationContext\s*\(/, 'explanations') || {}
    ),
  };
}

function enrichQuestion(q, helpers) {
  const out = { ...q };
  const section = String(out.section || '');
  const cleanPrompt = cleanPromptText(out.prompt);
  const { day1Mondai5Guide, mondai4Detailed, mondai4Translations, tqDict, day2Explanations } = helpers;

  let m5Guide = null;
  if (section.includes('用法')) {
    const bold = String(out.prompt || '').match(/<(?:b|strong)[^>]*>(.*?)<\/(?:b|strong)>/i);
    const quoted = String(out.prompt || '').match(/[「『](.+?)[」』]/);
    const candidates = [
      out.word && typeof out.word === 'object' ? out.word.word : out.word,
      bold && bold[1],
      quoted && quoted[1],
      cleanPrompt,
    ];
    for (const c of candidates) {
      const k = normalizeM5Key(c);
      if (k && day1Mondai5Guide[k]) {
        m5Guide = day1Mondai5Guide[k];
        break;
      }
    }
  }

  const m4Guide = section.includes('言い換え類義') ? mondai4Detailed[cleanPrompt] || null : null;
  const isSobaSynonym = section.includes('言い換え類義') && /そば/.test(cleanPrompt);

  if (!out.translation) {
    const tr =
      (m4Guide && m4Guide.translation) ||
      mondai4Translations[cleanPrompt] ||
      (m5Guide && m5Guide.meaning) ||
      tqDict[cleanPrompt] ||
      '';
    if (tr) out.translation = tr;
  }

  if (!out.explain) {
    const exp = day2Explanations[cleanPrompt] || (m5Guide && m5Guide.meaning) || '';
    if (exp) out.explain = exp;
  }

  if (!out.answerTranslation && m5Guide && m5Guide.answerTranslation) {
    out.answerTranslation = m5Guide.answerTranslation;
  }

  if (!out.answerSummary) {
    if (m4Guide && m4Guide.answer) {
      out.answerSummary = m4Guide.answer;
    } else if (isSobaSynonym && out.choices && out.choices[out.answer] === '近く') {
      out.answerSummary = '近く（ちかく） artinya “dekat”.';
    }
  }

  const hasWrongReasons = out.wrongReasons && Object.keys(out.wrongReasons).length > 0;
  if (!hasWrongReasons) {
    const srcWrong =
      (m4Guide && m4Guide.wrong) ||
      (m5Guide && m5Guide.wrong) ||
      (isSobaSynonym
        ? {
            1: '遠く（とおく） berarti “jauh”.',
            2: '奥（おく） berarti “bagian dalam” atau “bagian paling belakang”.',
            3: '外（そと） berarti “luar”.',
          }
        : null);
    if (srcWrong && Object.keys(srcWrong).length > 0) {
      const normalized = {};
      for (const [k, v] of Object.entries(srcWrong)) {
        normalized[String(k)] = String(v);
      }
      out.wrongReasons = normalized;
    }
  }

  if (!out.tips) {
    const targetWord =
      (out.word && typeof out.word === 'object' ? out.word.word : '') ||
      ((String(out.prompt || '').match(/<u[^>]*>(.*?)<\/u>/i) || [])[1] || '');
    const tip =
      (m4Guide && m4Guide.tip) ||
      (m5Guide && m5Guide.tip) ||
      (isSobaSynonym
        ? 'Ingat そば = dekat atau di sisi. Dalam kalimat 駅のそば, artinya berada di dekat stasiun. Jadi, padanan yang tepat adalah 近く（ちかく）。'
        : '') ||
      KANJI_TIPS[targetWord] ||
      '';
    if (tip) out.tips = tip;
  }

  return out;
}

function enrichKotobaQuizzes(quizzesMap, helpers) {
  const out = {};
  for (const [k, arr] of Object.entries(quizzesMap || {})) {
    out[k] = (arr || []).map((q) => enrichQuestion(q, helpers));
  }
  return out;
}

function buildSimfRegex(simfMap) {
  const keys = Object.keys(simfMap || {}).sort((a, b) => b.length - a.length);
  if (!keys.length) return null;
  return new RegExp(
    keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'),
    'g'
  );
}

function applySimFurigana(raw, simfRe, simfMap) {
  if (!raw || !simfRe) return String(raw || '');
  const parts = String(raw).split(/(<[^>]+>|\{[^}]+\})/g);
  return parts
    .map((part, i) => {
      if (!part || part.startsWith('<') || part.startsWith('{')) return part;
      return part.replace(simfRe, (m, offset, str) => {
        const atEnd = offset + m.length === str.length;
        if (str[offset + m.length] === '{' || (atEnd && parts[i + 1]?.startsWith('{'))) {
          return m;
        }
        return simfMap[m] || m;
      });
    })
    .join('');
}

function stripTags(s) {
  return String(s || '').replace(/<[^>]+>/g, '').replace(/\{[^}]+\}/g, '').replace(/\s+/g, ' ').trim();
}

function stripFgBracesOnly(s) {
  return String(s || '').replace(/([一-龠々]+)\{[^}]+\}/g, '$1').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

const searchIndex = { kotoba: [], bunpou: [] };

// ==================== KOTOBA N4 (Minna & Egg) ====================
{
  const html = fs.readFileSync(path.join(SRC, 'kotoba-n4.html'), 'utf8');
  const scripts = getScripts(html);
  const [s0, s1] = scripts;
  const ddMinna = evalVar(s0, 'dayDataMinna');
  const ddEgg = evalVar(s0, 'dayDataEgg');
  const fcMinna = evalVar(s1, 'flashcardSamplesMinna');
  const fcEgg = evalVar(s1, 'flashcardSamplesEgg');
  const rawQ = extractQuizzes(s0, 25);
  const helpers = extractKotobaHelpers(scripts);
  const quizzes = enrichKotobaQuizzes(rawQ.quizzes, helpers);
  const mixQuizzes = enrichKotobaQuizzes(rawQ.mixQuizzes, helpers);

  const mMinna = mergeKotobaDataset(ddMinna, fcMinna);
  const outMinna = {
    level: 'n4',
    mode: 'minna',
    dayLabel: 'Bab',
    dayOffset: 25,
    days: mMinna.days,
    quizzes: {},
    mixQuizzes: {},
  };
  fs.writeFileSync(path.join(OUT, 'kotoba-n4-minna.json'), JSON.stringify(outMinna));
  for (const [d, words] of Object.entries(outMinna.days)) {
    for (const w of words) {
      searchIndex.kotoba.push(['n4-minna', Number(d), w.no, w.word, w.reading, w.meaning]);
    }
  }
  console.log(`kotoba-n4-minna: ${Object.keys(outMinna.days).length} days, ${mMinna.totalWords} words (${mMinna.matchedExamples} w/ examples)`);

  const mEgg = mergeKotobaDataset(ddEgg, fcEgg);
  const outEgg = {
    level: 'n4',
    mode: 'egg',
    dayLabel: 'Hari',
    dayOffset: 0,
    days: mEgg.days,
    quizzes,
    mixQuizzes,
  };
  fs.writeFileSync(path.join(OUT, 'kotoba-n4-egg.json'), JSON.stringify(outEgg));
  for (const [d, words] of Object.entries(outEgg.days)) {
    for (const w of words) {
      searchIndex.kotoba.push(['n4-egg', Number(d), w.no, w.word, w.reading, w.meaning]);
    }
  }
  console.log(`kotoba-n4-egg: ${Object.keys(outEgg.days).length} days, ${mEgg.totalWords} words (${mEgg.matchedExamples} w/ examples), quizzes=${Object.keys(quizzes).length}, mix=${Object.keys(mixQuizzes).length}`);
}

// ==================== KOTOBA N3 ====================
{
  const html = fs.readFileSync(path.join(SRC, 'kotoba-n3.html'), 'utf8');
  const scripts = getScripts(html);
  const [s0, s1] = scripts;
  const dd = evalVar(s0, 'dayData');
  const fc = evalVar(s1, 'flashcardSamples');
  const rawQ = extractQuizzes(s0, 30);
  const helpers = extractKotobaHelpers(scripts);
  const quizzes = enrichKotobaQuizzes(rawQ.quizzes, helpers);
  const mixQuizzes = enrichKotobaQuizzes(rawQ.mixQuizzes, helpers);
  const merged = mergeKotobaDataset(dd, fc);
  const out = {
    level: 'n3',
    dayLabel: 'Hari',
    dayOffset: 0,
    days: merged.days,
    quizzes,
    mixQuizzes,
  };
  fs.writeFileSync(path.join(OUT, 'kotoba-n3.json'), JSON.stringify(out));
  for (const [d, words] of Object.entries(out.days)) {
    for (const w of words) {
      searchIndex.kotoba.push(['n3', Number(d), w.no, w.word, w.reading, w.meaning]);
    }
  }
  console.log(`kotoba-n3: ${Object.keys(out.days).length} days, ${merged.totalWords} words (${merged.matchedExamples} w/ examples), quizzes=${Object.keys(quizzes).length}, mix=${Object.keys(mixQuizzes).length}, helpers=(m5=${Object.keys(helpers.day1Mondai5Guide).length}, m4=${Object.keys(helpers.mondai4Detailed).length}, tr=${Object.keys(helpers.tqDict).length}, d2=${Object.keys(helpers.day2Explanations).length})`);
}

// ==================== KOTOBA N2 ====================
{
  const html = fs.readFileSync(path.join(SRC, 'kotoba-n2.html'), 'utf8');
  const scripts = getScripts(html);
  const [s0, s1] = scripts;
  const dd = evalVar(s0, 'dayData');
  const fc = evalVar(s1, 'flashcardSamples');
  const rawQ = extractQuizzes(s0, 40);
  const helpers = extractKotobaHelpers(scripts);
  const quizzes = enrichKotobaQuizzes(rawQ.quizzes, helpers);
  const mixQuizzes = enrichKotobaQuizzes(rawQ.mixQuizzes, helpers);
  const merged = mergeKotobaDataset(dd, fc);
  const out = {
    level: 'n2',
    dayLabel: 'Hari',
    dayOffset: 0,
    days: merged.days,
    quizzes,
    mixQuizzes,
  };
  fs.writeFileSync(path.join(OUT, 'kotoba-n2.json'), JSON.stringify(out));
  for (const [d, words] of Object.entries(out.days)) {
    for (const w of words) {
      searchIndex.kotoba.push(['n2', Number(d), w.no, w.word, w.reading, w.meaning]);
    }
  }
  console.log(`kotoba-n2: ${Object.keys(out.days).length} days, ${merged.totalWords} words (${merged.matchedExamples} w/ examples), quizzes=${Object.keys(quizzes).length}, mix=${Object.keys(mixQuizzes).length}`);
}

// ==================== BUNPOU N4 ====================
{
  const html = fs.readFileSync(path.join(SRC, 'bunpou-n4.html'), 'utf8');
  const [s0] = getScripts(html);
  const G = evalVar(s0, 'G') || {};
  const CH = evalVar(s0, 'CH') || {};
  const Q = evalVar(s0, 'Q') || {};

  // Parse chapter metadata from <details class="bab"> in HTML
  const babMeta = new Map();
  const babRe = /<details class="bab"[\s\S]*?<summary><h2>Bab\s*(\d+):\s*([\s\S]*?)<\/h2><p><b>([\s\S]*?)<\/b>([\s\S]*?)<\/p>/g;
  let bm;
  while ((bm = babRe.exec(html)) !== null) {
    const num = Number(bm[1]);
    let jpRaw = bm[2].trim();
    const fgMatch = jpRaw.match(/\+fg\('([^']+)'\)\+/);
    const jpTitle = fgMatch ? fgMatch[1] : stripTags(jpRaw);
    babMeta.set(num, {
      jpTitle,
      title: stripTags(bm[3]),
      desc: stripTags(bm[4]),
    });
  }

  const chapters = Object.keys(CH)
    .map(Number)
    .sort((a, b) => a - b)
    .map((num) => {
      const meta = babMeta.get(num) || { jpTitle: '', title: `Bab ${num}`, desc: '' };
      const qRaw = Q[num] || [];
      const shortQuiz = qRaw.map((item) => ({
        prompt: String(item[0] || ''),
        choices: Array.isArray(item[1]) ? item[1].map(String) : [],
        answer: Number(item[2] || 0),
        explanation: String(item[3] || ''),
        translation: item[4] ? String(item[4]) : undefined,
        grammarId: item[5] ? Number(item[5]) : undefined,
      }));
      return {
        num,
        label: `Bab ${num}`,
        title: meta.title,
        jpTitle: meta.jpTitle,
        desc: meta.desc,
        grammarIds: CH[num].map(Number),
        shortQuiz,
        simQuiz: [],
      };
    });

  const grammars = {};
  for (const [id, entry] of Object.entries(G)) {
    grammars[id] = { id: Number(id), ...entry };
    const ch = chapters.find((c) => c.grammarIds.includes(Number(id)));
    searchIndex.bunpou.push(['n4', ch ? ch.num : 26, Number(id), stripFgBracesOnly(entry.t), stripTags(entry.a)]);
  }

  fs.writeFileSync(path.join(OUT, 'bunpou-n4.json'), JSON.stringify({ level: 'n4', chapters, grammars }));
  console.log(`bunpou-n4: ${chapters.length} chapters, ${Object.keys(grammars).length} grammars`);
}

// ==================== BUNPOU N3 & N2 ====================
for (const level of ['n3', 'n2']) {
  const html = fs.readFileSync(path.join(SRC, `bunpou-${level}.html`), 'utf8');
  const [s0] = getScripts(html);
  const D = evalVar(s0, 'D') || [];
  const R = evalVar(s0, 'R') || [];
  const CH = evalVar(s0, 'CH') || [];
  const G = evalVar(s0, 'G') || {};
  const QS = evalVar(s0, 'QS') || {};
  const SIM = evalVar(s0, 'SIM') || {};
  const SIMP = evalVar(s0, 'SIMP') || {};
  const SIMF = evalVar(s0, 'SIMF') || {};
  const simfRe = buildSimfRegex(SIMF);

  const chapters = D.map((dItem, i) => {
    const num = i + 1;
    const range = CH[i] || [0, -1];
    const grammarIds = [];
    for (let gid = range[0]; gid <= range[1]; gid++) {
      if (G[gid]) grammarIds.push(gid);
    }
    const mapQuiz = (arr, applyFg) =>
      (arr || []).map((item) => {
        const promptRaw = String(item[0] || '');
        const choicesRaw = Array.isArray(item[1]) ? item[1].map(String) : [];
        const expRaw = String(item[3] || '');
        return {
          prompt: applyFg ? applySimFurigana(promptRaw, simfRe, SIMF) : promptRaw,
          choices: applyFg
            ? choicesRaw.map((c) => applySimFurigana(c, simfRe, SIMF))
            : choicesRaw,
          answer: Number(item[2] || 0),
          explanation: applyFg ? applySimFurigana(expRaw, simfRe, SIMF) : expRaw,
          translation: item[4] ? String(item[4]) : undefined,
          grammarId: item[5] ? Number(item[5]) : undefined,
          mondai: item[6] ? Number(item[6]) : undefined,
        };
      });
    const chapter = {
      num,
      label: `Bab ${num}`,
      title: String(dItem[0] || `Bab ${num}`),
      jpTitle: String(R[i] || ''),
      desc: String(dItem[1] || ''),
      grammarIds,
      shortQuiz: mapQuiz(QS[num], false),
      simQuiz: mapQuiz(SIM[num], Boolean(simfRe)),
    };
    if (SIMP[num]) {
      chapter.simPassage = {
        text: applySimFurigana(String(SIMP[num].t || ''), simfRe, SIMF),
        translation: String(SIMP[num].r || ''),
      };
    }
    return chapter;
  });

  const grammars = {};
  for (const [id, entry] of Object.entries(G)) {
    grammars[id] = { id: Number(id), ...entry };
    const ch = chapters.find((c) => c.grammarIds.includes(Number(id)));
    searchIndex.bunpou.push([level, ch ? ch.num : 1, Number(id), stripFgBracesOnly(entry.t), stripTags(entry.a)]);
  }

  fs.writeFileSync(path.join(OUT, `bunpou-${level}.json`), JSON.stringify({ level, chapters, grammars }));
  console.log(`bunpou-${level}: ${chapters.length} chapters, ${Object.keys(grammars).length} grammars, simPassages=${chapters.filter((c) => c.simPassage).length}, simf=${Object.keys(SIMF).length}`);
}

fs.writeFileSync(path.join(OUT, 'search-index.json'), JSON.stringify(searchIndex));
console.log(`search-index: ${searchIndex.kotoba.length} kotoba entries, ${searchIndex.bunpou.length} bunpou entries`);
