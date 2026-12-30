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
  const [s0, s1] = getScripts(html);
  const ddMinna = evalVar(s0, 'dayDataMinna');
  const ddEgg = evalVar(s0, 'dayDataEgg');
  const fcMinna = evalVar(s1, 'flashcardSamplesMinna');
  const fcEgg = evalVar(s1, 'flashcardSamplesEgg');
  const { quizzes, mixQuizzes } = extractQuizzes(s0, 25);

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
  const [s0, s1] = getScripts(html);
  const dd = evalVar(s0, 'dayData');
  const fc = evalVar(s1, 'flashcardSamples');
  const { quizzes, mixQuizzes } = extractQuizzes(s0, 30);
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
  console.log(`kotoba-n3: ${Object.keys(out.days).length} days, ${merged.totalWords} words (${merged.matchedExamples} w/ examples), quizzes=${Object.keys(quizzes).length}, mix=${Object.keys(mixQuizzes).length}`);
}

// ==================== KOTOBA N2 ====================
{
  const html = fs.readFileSync(path.join(SRC, 'kotoba-n2.html'), 'utf8');
  const [s0, s1] = getScripts(html);
  const dd = evalVar(s0, 'dayData');
  const fc = evalVar(s1, 'flashcardSamples');
  const { quizzes, mixQuizzes } = extractQuizzes(s0, 40);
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

  const chapters = D.map((dItem, i) => {
    const num = i + 1;
    const range = CH[i] || [0, -1];
    const grammarIds = [];
    for (let gid = range[0]; gid <= range[1]; gid++) {
      if (G[gid]) grammarIds.push(gid);
    }
    const mapQuiz = (arr) =>
      (arr || []).map((item) => ({
        prompt: String(item[0] || ''),
        choices: Array.isArray(item[1]) ? item[1].map(String) : [],
        answer: Number(item[2] || 0),
        explanation: String(item[3] || ''),
        translation: item[4] ? String(item[4]) : undefined,
        mondai: item[6] ? Number(item[6]) : undefined,
      }));
    return {
      num,
      label: `Bab ${num}`,
      title: String(dItem[0] || `Bab ${num}`),
      jpTitle: String(R[i] || ''),
      desc: String(dItem[1] || ''),
      grammarIds,
      shortQuiz: mapQuiz(QS[num]),
      simQuiz: mapQuiz(SIM[num]),
    };
  });

  const grammars = {};
  for (const [id, entry] of Object.entries(G)) {
    grammars[id] = { id: Number(id), ...entry };
    const ch = chapters.find((c) => c.grammarIds.includes(Number(id)));
    searchIndex.bunpou.push([level, ch ? ch.num : 1, Number(id), stripFgBracesOnly(entry.t), stripTags(entry.a)]);
  }

  fs.writeFileSync(path.join(OUT, `bunpou-${level}.json`), JSON.stringify({ level, chapters, grammars }));
  console.log(`bunpou-${level}: ${chapters.length} chapters, ${Object.keys(grammars).length} grammars`);
}

fs.writeFileSync(path.join(OUT, 'search-index.json'), JSON.stringify(searchIndex));
console.log(`search-index: ${searchIndex.kotoba.length} kotoba entries, ${searchIndex.bunpou.length} bunpou entries`);
