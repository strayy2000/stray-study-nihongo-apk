export type JlptLevel = 'n4' | 'n3' | 'n2';
export type StudyMode = 'kotoba' | 'bunpou';
export type N4Mode = 'minna' | 'egg';
export type DatasetKey = 'n4-minna' | 'n4-egg' | 'n3' | 'n2';
export type MainTab = 'beranda' | 'kotoba' | 'bunpou' | 'simulasi' | 'target';
export type ThemeId = 'blue' | 'dark' | 'green' | 'purple';

export interface KotobaWord {
  no: number;
  word: string;
  reading: string;
  meaning: string;
  examples: [string, string][]; // [jpWithRuby, idTranslation]
}

export interface QuizChoiceDetail {
  no?: number;
  word?: string;
  reading?: string;
  meaning?: string;
}

export interface QuizQuestion {
  section?: string;
  prompt: string;
  choices: string[];
  answer: number;
  translation?: string;
  explanation?: string;
  explain?: string;
  detailExplanation?: string;
  tips?: string;
  wrongReasons?: Record<string, string>;
  distractorExplanations?: Record<string, string>;
  choiceDetails?: (QuizChoiceDetail | null)[];
  choiceTranslations?: string[];
  answerTranslation?: string;
  answerSummary?: string;
  formedWord?: QuizChoiceDetail;
  word?: QuizChoiceDetail;
  underline?: string | string[];
  day?: number;
  isAuto?: boolean;
}

export interface KotobaDataset {
  level: JlptLevel;
  mode?: N4Mode;
  dayLabel: string; // "Hari" | "Bab"
  dayOffset: number; // 0 or 25
  days: Record<string, KotobaWord[]>;
  quizzes: Record<string, QuizQuestion[]>;
  mixQuizzes: Record<string, QuizQuestion[]>;
}

export interface GrammarEntry {
  id: number;
  t: string; // pattern title
  a: string; // short meaning
  ab: string[]; // bullet explanation (may contain HTML/furigana)
  r: [string, string[]][]; // formation rules: [ruleLabel, [examples...]]
  c: [string, string][]; // example sentences: [jp, id]
  n?: string; // optional note
  k?: string; // optional extra note
}

export interface BunpouQuizItem {
  prompt: string;
  choices: string[];
  answer: number;
  explanation: string;
  translation?: string;
  grammarId?: number;
  mondai?: number;
}

export interface BunpouChapter {
  num: number;
  label: string; // "Bab 1" or "Bab 26"
  title: string;
  jpTitle: string;
  desc: string;
  grammarIds: number[];
  shortQuiz: BunpouQuizItem[];
  simQuiz: BunpouQuizItem[];
  simPassage?: {
    text: string;
    translation: string;
  };
}

export interface BunpouDataset {
  level: JlptLevel;
  chapters: BunpouChapter[];
  grammars: Record<string, GrammarEntry>;
}

export interface SearchIndex {
  // [datasetKey, dayNum, no, word, reading, meaning]
  kotoba: [DatasetKey, number, number, string, string, string][];
  // [level, chapterNum, grammarId, title, meaning]
  bunpou: [JlptLevel, number, number, string, string][];
}

export interface FlashcardProgressItem {
  type: 'learning' | 'review';
  due: number;
  interval: number;
  lastReviewed: number;
  reps: number;
  lastRating: string;
}

export interface TargetJlptConfig {
  level: JlptLevel;
  sessionType: 'july' | 'december' | 'custom';
  targetDate: string; // YYYY-MM-DD
  customPace: number | null;
  startDate?: string; // YYYY-MM-DD
}

export interface DifficultWord {
  key: string; // `${dataset}:${day}:${no}`
  dataset: DatasetKey;
  day: number;
  no: number;
  word: string;
  reading: string;
  meaning: string;
  count: number;
  updatedAt: number;
}

export interface QuizHistoryWrongItem {
  prompt: string;
  selected: string;
  correct: string;
  explanation?: string;
  translation?: string;
}

export interface QuizHistoryItem {
  id: string;
  date: string; // ISO
  mode: 'kotoba' | 'bunpou';
  level: JlptLevel;
  dataset?: DatasetKey;
  title: string;
  score: number; // 0..100
  correct: number;
  total: number;
  durationSec: number;
  wrongItems: QuizHistoryWrongItem[];
}

export interface ReminderSessionSlot {
  id: string;
  label: string;
  enabled: boolean;
  time: string; // "HH:MM"
  words: number;
}

export interface AppSettings {
  theme: ThemeId;
  reminderEnabled: boolean;
  reminderTime: string; // "HH:MM"
  reminderSessions: ReminderSessionSlot[];
  ttsRate: 1.0 | 0.8;
}

export interface ApkUserData {
  targetJlpt: TargetJlptConfig;
  difficultWords: Record<string, DifficultWord>;
  quizHistory: QuizHistoryItem[];
  dailyLearned: Record<string, number>; // "YYYY-MM-DD" -> count
  studySecondsByDate: Record<string, number>; // "YYYY-MM-DD" -> seconds
  scheduleDone: Record<string, boolean>; // taskKey -> completed
  settings: AppSettings;
  updatedAt: number;
}

export interface FlashcardLaunchState {
  dataset: DatasetKey;
  day: number;
  words: KotobaWord[];
  initialIndex: number;
  initialFlipped: boolean;
  title: string;
  srsMode?: boolean;
  part?: 1 | 2;
  isDifficultDeck?: boolean;
  difficultKeys?: string[]; // matching words indices -> difficultKey
}
