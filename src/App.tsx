import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  Home,
  BookOpen,
  Languages,
  Trophy,
  Search,
  Cloud,
  User,
  Target,
} from 'lucide-react';
import type {
  ApkUserData,
  AppSettings,
  BunpouDataset,
  DatasetKey,
  DifficultWord,
  FlashcardLaunchState,
  FlashcardProgressItem,
  JlptLevel,
  KotobaDataset,
  KotobaWord,
  MainTab,
  N4Mode,
  QuizHistoryItem,
  SearchIndex,
  StudyMode,
  TargetJlptConfig,
} from './types';
import {
  fetchAndMergeApkData,
  fetchAndMergeFlashcard,
  fetchRemoteLearned,
  getAccountLabel,
  getStoredUser,
  loadLocalApkData,
  loadLocalFlashcard,
  loadLocalLearned,
  pushApkDataDebounced,
  pushFlashcardDebounced,
  saveLocalLearned,
  saveOneRemoteLearned,
  setStoredUser,
} from './services/firebase';
import {
  computeNextSrsState,
  countMasteredInDataset,
  findNextDueIndex,
  getFlashcardKey,
  getPartWords,
  resetPartInProgress,
  type SrsRating,
} from './services/flashcardSrs';
import {
  calcAutoPace,
  calcDaysLeft,
  getTodayIso,
} from './services/jlptTarget';
import type { KotobaSessionFilter, ScheduleAction } from './services/studySchedule';
import { syncDailyReminder } from './services/notifications';
import { HomeView } from './views/HomeView';
import { KotobaView } from './views/KotobaView';
import { BunpouView } from './views/BunpouView';
import { SimulasiView } from './views/SimulasiView';
import { FlashcardModal } from './components/FlashcardModal';
import { FlashcardDashboardModal } from './components/FlashcardDashboardModal';
import { TargetView } from './views/TargetView';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { SettingsModal } from './components/SettingsModal';

const TOTAL_WORDS_BY_DATASET: Record<DatasetKey, number> = {
  'n4-minna': 1154,
  'n4-egg': 757,
  n3: 2159,
  n2: 3434,
};

const ALL_DATASETS: DatasetKey[] = ['n2', 'n3', 'n4-minna', 'n4-egg'];

const THEME_BG: Record<AppSettings['theme'], string> = {
  blue: '#F3F7FB',
  dark: '#0F172A',
  green: '#F2F8F5',
  purple: '#F6F4FB',
};

export interface BunpouTargetScope {
  chapterNum: number;
  grammarIds: number[];
  label: string;
  taskKey?: string;
}

export function App() {
  const [activeTab, setActiveTab] = useState<MainTab>('beranda');
  const [mode, setMode] = useState<StudyMode>('kotoba');
  const [level, setLevel] = useState<JlptLevel>('n2');
  const [n4Mode, setN4Mode] = useState<N4Mode>('minna');
  const [selectedDay, setSelectedDay] = useState(1);
  const [kotobaSessionFilter, setKotobaSessionFilter] = useState<KotobaSessionFilter | null>(null);
  const [bunpouChapter, setBunpouChapter] = useState<number | null>(null);
  const [bunpouGrammarId, setBunpouGrammarId] = useState<number | null>(null);
  const [bunpouTargetScope, setBunpouTargetScope] = useState<BunpouTargetScope | null>(null);
  const [simSubTab, setSimSubTab] = useState<'ujian' | 'sulit' | 'riwayat'>('ujian');
  const [simSelectedDay, setSimSelectedDay] = useState<number>(1);
  const [targetSubTab, setTargetSubTab] = useState<'jadwal' | 'stat' | 'atur'>('jadwal');
  const [targetSubTabReqKey, setTargetSubTabReqKey] = useState(0);

  // Cached JSON datasets
  const kotobaCache = useRef<Partial<Record<DatasetKey, KotobaDataset>>>({});
  const bunpouCache = useRef<Partial<Record<JlptLevel, BunpouDataset>>>({});
  const [kotobaVersion, setKotobaVersion] = useState(0);
  const [bunpouVersion, setBunpouVersion] = useState(0);
  const [searchIndex, setSearchIndex] = useState<SearchIndex | null>(null);

  // Auth & synced progress
  const [currentUser, setCurrentUser] = useState<string>(() => getStoredUser());
  const [syncStatus, setSyncStatus] = useState<string>('Belum login (tersimpan lokal di HP)');
  const [isSyncing, setIsSyncing] = useState(false);
  const [learnedMaps, setLearnedMaps] = useState<Record<DatasetKey, Record<string, number[]>>>(() => {
    const u = getStoredUser();
    return {
      n2: loadLocalLearned('n2', u),
      n3: loadLocalLearned('n3', u),
      'n4-minna': loadLocalLearned('n4-minna', u),
      'n4-egg': loadLocalLearned('n4-egg', u),
    };
  });
  const learnedMapsRef = useRef(learnedMaps);
  learnedMapsRef.current = learnedMaps;
  const [flashcardMaps, setFlashcardMaps] = useState<
    Record<DatasetKey, Record<string, FlashcardProgressItem>>
  >(() => {
    const u = getStoredUser();
    return {
      n2: loadLocalFlashcard('n2', u),
      n3: loadLocalFlashcard('n3', u),
      'n4-minna': loadLocalFlashcard('n4-minna', u),
      'n4-egg': loadLocalFlashcard('n4-egg', u),
    };
  });
  const flashcardMapsRef = useRef(flashcardMaps);
  flashcardMapsRef.current = flashcardMaps;
  const [userData, setUserData] = useState<ApkUserData>(() => loadLocalApkData(getStoredUser()));

  // Modals & toast
  const [showFlashcardDashboard, setShowFlashcardDashboard] = useState(false);
  const [flashcardDashboardDay, setFlashcardDashboardDay] = useState<number | null>(null);
  const [flashcardState, setFlashcardState] = useState<FlashcardLaunchState | null>(null);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [reminderMessage, setReminderMessage] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Persistent study timer across tabs
  const [timerMode, setTimerMode] = useState<'countdown' | 'stopwatch'>('countdown');
  const [timerPresetMin, setTimerPresetMin] = useState<number>(15);
  const [timerTag, setTimerTag] = useState<string>('pagi');
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerBaseSec, setTimerBaseSec] = useState(0);
  const [timerStartedAt, setTimerStartedAt] = useState<number | null>(null);
  const [timerNow, setTimerNow] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => setTimerNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [timerRunning]);

  const timerElapsedSec =
    timerBaseSec +
    (timerRunning && timerStartedAt ? Math.max(0, Math.floor((timerNow - timerStartedAt) / 1000)) : 0);

  const datasetKey: DatasetKey = useMemo(() => {
    if (level === 'n4') return n4Mode === 'egg' ? 'n4-egg' : 'n4-minna';
    return level;
  }, [level, n4Mode]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  // Loaders
  const loadKotobaDataset = useCallback(async (dk: DatasetKey): Promise<KotobaDataset | null> => {
    if (kotobaCache.current[dk]) return kotobaCache.current[dk]!;
    try {
      const res = await fetch(`./data/kotoba-${dk}.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as KotobaDataset;
      kotobaCache.current[dk] = json;
      setKotobaVersion((v) => v + 1);
      return json;
    } catch (err) {
      console.warn(`Failed loading kotoba-${dk}:`, err);
      return null;
    }
  }, []);

  const loadBunpouDataset = useCallback(async (lv: JlptLevel): Promise<BunpouDataset | null> => {
    if (bunpouCache.current[lv]) return bunpouCache.current[lv]!;
    try {
      const res = await fetch(`./data/bunpou-${lv}.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as BunpouDataset;
      bunpouCache.current[lv] = json;
      setBunpouVersion((v) => v + 1);
      return json;
    } catch (err) {
      console.warn(`Failed loading bunpou-${lv}:`, err);
      return null;
    }
  }, []);

  // Load active datasets & search index
  useEffect(() => {
    loadKotobaDataset(datasetKey);
  }, [datasetKey, loadKotobaDataset]);

  useEffect(() => {
    loadBunpouDataset(level);
  }, [level, loadBunpouDataset]);

  const targetLevel = userData.targetJlpt.level;
  const targetDatasetKey: DatasetKey = useMemo(() => {
    if (targetLevel === 'n4') return n4Mode === 'egg' ? 'n4-egg' : 'n4-minna';
    return targetLevel;
  }, [targetLevel, n4Mode]);

  useEffect(() => {
    if (activeTab === 'target') {
      loadKotobaDataset(targetDatasetKey);
      loadBunpouDataset(targetLevel);
    }
  }, [activeTab, targetDatasetKey, targetLevel, loadKotobaDataset, loadBunpouDataset]);

  useEffect(() => {
    fetch('./data/search-index.json')
      .then((r) => r.json())
      .then((idx: SearchIndex) => setSearchIndex(idx))
      .catch((e) => console.warn('Search index failed:', e));
  }, []);

  // Apply theme CSS attribute & Android StatusBar
  useEffect(() => {
    const theme = userData.settings.theme || 'blue';
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_BG[theme]);
    if (Capacitor.isNativePlatform()) {
      StatusBar.setBackgroundColor({ color: THEME_BG[theme] }).catch(() => {});
      StatusBar.setStyle({ style: theme === 'dark' ? Style.Dark : Style.Light }).catch(() => {});
    }
  }, [userData.settings.theme]);

  // Sync from Firebase on login / manual trigger (independent per path so one error never blocks others)
  const syncAllFromCloud = useCallback(
    async (username: string) => {
      if (!username) return;
      setIsSyncing(true);
      setSyncStatus(`Menyinkronkan akun ${getAccountLabel(username)}…`);
      const countTotal = (m: Record<string, number[]>) =>
        Object.values(m).reduce((acc, arr) => acc + arr.length, 0);

      try {
        const [
          n2Res,
          n3Res,
          n4mRes,
          n4eRes,
          fcN2Res,
          fcN3Res,
          fcN4mRes,
          fcN4eRes,
          extRes,
        ] = await Promise.allSettled([
          fetchRemoteLearned('n2', username),
          fetchRemoteLearned('n3', username),
          fetchRemoteLearned('n4-minna', username),
          fetchRemoteLearned('n4-egg', username),
          fetchAndMergeFlashcard('n2', username),
          fetchAndMergeFlashcard('n3', username),
          fetchAndMergeFlashcard('n4-minna', username),
          fetchAndMergeFlashcard('n4-egg', username),
          fetchAndMergeApkData(username),
        ]);

        const label = getAccountLabel(username);
        let fulfilledLearned = 0;
        const failedLabels: string[] = [];

        if (n2Res.status === 'fulfilled') fulfilledLearned++;
        else {
          failedLabels.push('N2');
          console.warn('Sync N2 failed:', n2Res.reason);
        }
        if (n3Res.status === 'fulfilled') fulfilledLearned++;
        else {
          failedLabels.push('N3');
          console.warn('Sync N3 failed:', n3Res.reason);
        }
        if (n4mRes.status === 'fulfilled') fulfilledLearned++;
        else {
          failedLabels.push('N4 Minna');
          console.warn('Sync N4 Minna failed:', n4mRes.reason);
        }
        if (n4eRes.status === 'fulfilled') fulfilledLearned++;
        else {
          failedLabels.push('N4 Egg');
          console.warn('Sync N4 Egg failed:', n4eRes.reason);
        }

        setLearnedMaps((prev) => ({
          n2: n2Res.status === 'fulfilled' ? n2Res.value : prev.n2,
          n3: n3Res.status === 'fulfilled' ? n3Res.value : prev.n3,
          'n4-minna': n4mRes.status === 'fulfilled' ? n4mRes.value : prev['n4-minna'],
          'n4-egg': n4eRes.status === 'fulfilled' ? n4eRes.value : prev['n4-egg'],
        }));

        if (fcN2Res.status === 'rejected') console.warn('Sync FC N2 failed:', fcN2Res.reason);
        if (fcN3Res.status === 'rejected') console.warn('Sync FC N3 failed:', fcN3Res.reason);
        if (fcN4mRes.status === 'rejected') console.warn('Sync FC N4 Minna failed:', fcN4mRes.reason);
        if (fcN4eRes.status === 'rejected') console.warn('Sync FC N4 Egg failed:', fcN4eRes.reason);

        setFlashcardMaps((prev) => ({
          n2: fcN2Res.status === 'fulfilled' ? fcN2Res.value : prev.n2,
          n3: fcN3Res.status === 'fulfilled' ? fcN3Res.value : prev.n3,
          'n4-minna': fcN4mRes.status === 'fulfilled' ? fcN4mRes.value : prev['n4-minna'],
          'n4-egg': fcN4eRes.status === 'fulfilled' ? fcN4eRes.value : prev['n4-egg'],
        }));

        let extOk = true;
        if (extRes.status === 'fulfilled') {
          setUserData(extRes.value.data);
          extOk = extRes.value.synced;
          if (!extOk) failedLabels.push('data APK');
        } else {
          extOk = false;
          failedLabels.push('data APK');
          console.warn('Sync APK data failed:', extRes.reason);
        }

        if (fulfilledLearned === 0) {
          setSyncStatus('Gagal terhubung ke Firebase. Data lokal tetap aman.');
        } else {
          const fallback = learnedMapsRef.current;
          const n2c = n2Res.status === 'fulfilled' ? countTotal(n2Res.value) : countTotal(fallback.n2);
          const n3c = n3Res.status === 'fulfilled' ? countTotal(n3Res.value) : countTotal(fallback.n3);
          const n4mc = n4mRes.status === 'fulfilled' ? countTotal(n4mRes.value) : countTotal(fallback['n4-minna']);
          const n4ec = n4eRes.status === 'fulfilled' ? countTotal(n4eRes.value) : countTotal(fallback['n4-egg']);
          const n4c = n4mc + n4ec;
          const summary = `N2: ${n2c}, N3: ${n3c}, N4: ${n4c} kata`;
          if (failedLabels.length === 0 && extOk) {
            setSyncStatus(`Tersinkron (${label}) · ${summary}`);
          } else {
            setSyncStatus(
              `Tersinkron sebagian (${label}) · ${summary} (kendala: ${failedLabels.join(', ')})`
            );
          }
        }
      } finally {
        setIsSyncing(false);
      }
    },
    []
  );

  useEffect(() => {
    if (currentUser) {
      syncAllFromCloud(currentUser);
    }
  }, [currentUser, syncAllFromCloud]);

  // Android Hardware Back Button
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const subPromise = CapApp.addListener('backButton', () => {
      if (flashcardState) {
        setFlashcardState(null);
      } else if (showFlashcardDashboard) {
        if (flashcardDashboardDay !== null) setFlashcardDashboardDay(null);
        else setShowFlashcardDashboard(false);
      } else if (showSearchModal) {
        setShowSearchModal(false);
      } else if (showSettingsModal) {
        setShowSettingsModal(false);
      } else if (activeTab === 'bunpou' && bunpouGrammarId !== null) {
        setBunpouGrammarId(null);
      } else if (activeTab === 'bunpou' && bunpouChapter !== null) {
        setBunpouChapter(null);
      } else if (activeTab !== 'beranda') {
        setActiveTab('beranda');
      } else {
        CapApp.exitApp();
      }
    });
    return () => {
      subPromise.then((sub) => sub.remove()).catch(() => {});
    };
  }, [
    flashcardState,
    showFlashcardDashboard,
    flashcardDashboardDay,
    showSearchModal,
    showSettingsModal,
    activeTab,
    bunpouGrammarId,
    bunpouChapter,
  ]);

  // Derived stats
  const activeKotoba = kotobaCache.current[datasetKey] || null;
  const activeBunpou = bunpouCache.current[level] || null;
  const activeLearned = learnedMaps[datasetKey] || {};
  const activeFlashcardProgress = flashcardMaps[datasetKey] || {};
  const targetKotoba = kotobaCache.current[targetDatasetKey] || null;
  const targetBunpou = bunpouCache.current[targetLevel] || null;
  const targetLearnedMap = learnedMaps[targetDatasetKey] || {};
  void kotobaVersion;
  void bunpouVersion;

  const flashcardMasteredCount = useMemo(
    () => countMasteredInDataset(activeKotoba, activeFlashcardProgress).mastered,
    [activeKotoba, activeFlashcardProgress, kotobaVersion]
  );

  const targetFlashcardMastered = useMemo(
    () => countMasteredInDataset(targetKotoba, flashcardMaps[targetDatasetKey] || {}).mastered,
    [targetKotoba, flashcardMaps, targetDatasetKey, kotobaVersion]
  );

  const wordStatsByLevel: Record<JlptLevel, { total: number; learned: number }> = useMemo(() => {
    const countMap = (dk: DatasetKey) =>
      Object.values(learnedMaps[dk] || {}).reduce((acc, arr) => acc + arr.length, 0);
    return {
      n2: { total: TOTAL_WORDS_BY_DATASET.n2, learned: countMap('n2') },
      n3: { total: TOTAL_WORDS_BY_DATASET.n3, learned: countMap('n3') },
      n4: {
        total: TOTAL_WORDS_BY_DATASET['n4-minna'] + TOTAL_WORDS_BY_DATASET['n4-egg'],
        learned: countMap('n4-minna') + countMap('n4-egg'),
      },
    };
  }, [learnedMaps]);

  const targetStats = wordStatsByLevel[userData.targetJlpt.level];
  const todayIso = getTodayIso();
  const todayLearnedCount = userData.dailyLearned[todayIso] || 0;
  const dailySessionWords = useMemo(() => {
    const enabled = (userData.settings.reminderSessions || []).filter((s) => s.enabled);
    const sum = enabled.reduce((acc, s) => acc + s.words, 0);
    return sum > 0 ? sum : 50;
  }, [userData.settings.reminderSessions]);

  const difficultKeys = useMemo(
    () => new Set(Object.keys(userData.difficultWords)),
    [userData.difficultWords]
  );

  // Mutations
  const updateUserData = useCallback(
    (updater: (prev: ApkUserData) => ApkUserData) => {
      setUserData((prev) => {
        const next = updater(prev);
        pushApkDataDebounced(currentUser, next);
        return next;
      });
    },
    [currentUser]
  );

  const isWordLearned = useCallback(
    (dk: DatasetKey, day: number, no: number) =>
      Boolean(learnedMaps[dk]?.[String(day)]?.includes(no)),
    [learnedMaps]
  );

  const toggleLearned = useCallback(
    (dk: DatasetKey, day: number, no: number, forceValue?: boolean) => {
      const currentArr = learnedMaps[dk]?.[String(day)] || [];
      const already = currentArr.includes(no);
      const nextVal = forceValue !== undefined ? forceValue : !already;
      if (nextVal === already) return;

      const updatedDayArr = nextVal
        ? [...currentArr, no]
        : currentArr.filter((x) => x !== no);

      const nextDatasetMap = {
        ...(learnedMaps[dk] || {}),
        [String(day)]: updatedDayArr,
      };

      setLearnedMaps((prev) => ({
        ...prev,
        [dk]: nextDatasetMap,
      }));
      saveLocalLearned(dk, currentUser, nextDatasetMap);

      if (nextVal) {
        const matchFilter =
          kotobaSessionFilter &&
          dk === datasetKey &&
          day === kotobaSessionFilter.day &&
          no >= kotobaSessionFilter.start &&
          no <= kotobaSessionFilter.end &&
          Boolean(kotobaSessionFilter.taskKey);

        let autoCompleteLabel = '';
        let autoCompleteCount = 0;
        let autoTaskKey = '';
        let autoSlotId: string | undefined;
        let autoAllSlotIds: string[] | undefined;

        if (matchFilter && kotobaSessionFilter?.taskKey) {
          const sliceWords = (kotobaCache.current[dk]?.days[String(day)] || []).filter(
            (w) => w.no >= kotobaSessionFilter.start && w.no <= kotobaSessionFilter.end
          );
          const allSliceLearned =
            sliceWords.length > 0 && sliceWords.every((w) => updatedDayArr.includes(w.no));
          const alreadyDone = Boolean(
            kotobaSessionFilter.slotId
              ? userData.scheduleDone?.[`${kotobaSessionFilter.taskKey}_${kotobaSessionFilter.slotId}`]
              : userData.scheduleDone?.[kotobaSessionFilter.taskKey]
          );
          if (allSliceLearned && !alreadyDone) {
            autoCompleteLabel = kotobaSessionFilter.label;
            autoCompleteCount = sliceWords.length;
            autoTaskKey = kotobaSessionFilter.taskKey;
            autoSlotId = kotobaSessionFilter.slotId;
            autoAllSlotIds = kotobaSessionFilter.allSlotIds;
          }
        }

        updateUserData((prev) => {
          const nextDaily = {
            ...prev.dailyLearned,
            [getTodayIso()]: (prev.dailyLearned[getTodayIso()] || 0) + 1,
          };
          if (!autoTaskKey) {
            return { ...prev, dailyLearned: nextDaily };
          }
          const nextSchedule = { ...(prev.scheduleDone || {}) };
          if (autoSlotId && autoAllSlotIds) {
            nextSchedule[`${autoTaskKey}_${autoSlotId}`] = true;
            const allDone =
              autoAllSlotIds.length > 0 &&
              autoAllSlotIds.every((id) => Boolean(nextSchedule[`${autoTaskKey}_${id}`]));
            if (allDone) nextSchedule[autoTaskKey] = true;
          } else {
            nextSchedule[autoTaskKey] = true;
          }
          return { ...prev, dailyLearned: nextDaily, scheduleDone: nextSchedule };
        });

        if (autoTaskKey) {
          showToast(`${autoCompleteLabel} (${autoCompleteCount} kata) selesai! ✓`);
        }
      }

      if (currentUser) {
        saveOneRemoteLearned(dk, currentUser, day, no, nextVal).catch((err) => {
          console.warn('Failed writing learned word:', err);
          showToast('Offline: tersimpan lokal, akan disinkronkan lagi.');
        });
      }
    },
    [learnedMaps, currentUser, updateUserData, showToast, kotobaSessionFilter, datasetKey, userData.scheduleDone]
  );

  const markDifficult = useCallback(
    (dk: DatasetKey, day: number, word: KotobaWord) => {
      const key = `${dk}:${day}:${word.no}`;
      updateUserData((prev) => {
        const old = prev.difficultWords[key];
        return {
          ...prev,
          difficultWords: {
            ...prev.difficultWords,
            [key]: {
              key,
              dataset: dk,
              day,
              no: word.no,
              word: word.word,
              reading: word.reading,
              meaning: word.meaning,
              count: (old?.count || 0) + 1,
              updatedAt: Date.now(),
            },
          },
        };
      });
      showToast(`“${word.word}” masuk daftar Kata Sulit`);
    },
    [updateUserData, showToast]
  );

  const removeDifficult = useCallback(
    (key: string) => {
      updateUserData((prev) => {
        const next = { ...prev.difficultWords };
        delete next[key];
        return { ...prev, difficultWords: next };
      });
    },
    [updateUserData]
  );

  const addStudySeconds = useCallback(
    (sec: number) => {
      const safe = Math.max(0, Math.round(sec));
      if (safe <= 0) return;
      const dayIso = getTodayIso();
      updateUserData((prev) => ({
        ...prev,
        studySecondsByDate: {
          ...(prev.studySecondsByDate || {}),
          [dayIso]: ((prev.studySecondsByDate || {})[dayIso] || 0) + safe,
        },
      }));
    },
    [updateUserData]
  );

  // Auto-complete countdown timer
  useEffect(() => {
    const targetSec = timerPresetMin * 60;
    if (timerMode === 'countdown' && timerRunning && timerElapsedSec >= targetSec) {
      setTimerRunning(false);
      setTimerStartedAt(null);
      setTimerBaseSec(0);
      addStudySeconds(targetSec);
      showToast(`Sesi fokus ${timerPresetMin} menit selesai & tersimpan!`);
    }
  }, [timerMode, timerRunning, timerElapsedSec, timerPresetMin, addStudySeconds, showToast]);

  const handleTimerToggleStartPause = useCallback(() => {
    if (timerRunning) {
      const now = Date.now();
      const extra = timerStartedAt ? Math.max(0, Math.floor((now - timerStartedAt) / 1000)) : 0;
      setTimerBaseSec((b) => b + extra);
      setTimerRunning(false);
      setTimerStartedAt(null);
    } else {
      const now = Date.now();
      setTimerNow(now);
      setTimerStartedAt(now);
      setTimerRunning(true);
    }
  }, [timerRunning, timerStartedAt]);

  const handleTimerReset = useCallback(() => {
    setTimerRunning(false);
    setTimerStartedAt(null);
    setTimerBaseSec(0);
  }, []);

  const handleTimerSaveNow = useCallback(() => {
    const now = Date.now();
    const total =
      timerBaseSec +
      (timerRunning && timerStartedAt ? Math.max(0, Math.floor((now - timerStartedAt) / 1000)) : 0);
    if (total <= 0) return;
    addStudySeconds(total);
    setTimerRunning(false);
    setTimerStartedAt(null);
    setTimerBaseSec(0);
    const label = total < 60 ? `${total} detik` : `${Math.round(total / 60)} menit`;
    showToast(`Waktu belajar ${label} tersimpan!`);
  }, [timerBaseSec, timerRunning, timerStartedAt, addStudySeconds, showToast]);

  const handleTimerSetMode = useCallback((m: 'countdown' | 'stopwatch') => {
    setTimerRunning(false);
    setTimerStartedAt(null);
    setTimerBaseSec(0);
    setTimerMode(m);
  }, []);

  const handleTimerSetPresetMin = useCallback((min: number) => {
    setTimerRunning(false);
    setTimerStartedAt(null);
    setTimerBaseSec(0);
    setTimerPresetMin(min);
  }, []);

  const timerControls = useMemo(
    () => ({
      mode: timerMode,
      presetMin: timerPresetMin,
      tag: timerTag,
      running: timerRunning,
      elapsedSec: timerElapsedSec,
      setMode: handleTimerSetMode,
      setPresetMin: handleTimerSetPresetMin,
      setTag: setTimerTag,
      toggleStartPause: handleTimerToggleStartPause,
      reset: handleTimerReset,
      saveNow: handleTimerSaveNow,
    }),
    [
      timerMode,
      timerPresetMin,
      timerTag,
      timerRunning,
      timerElapsedSec,
      handleTimerSetMode,
      handleTimerSetPresetMin,
      handleTimerToggleStartPause,
      handleTimerReset,
      handleTimerSaveNow,
    ]
  );

  const saveQuizHistory = useCallback(
    (item: QuizHistoryItem) => {
      const dayIso = getTodayIso();
      const dur = Math.max(0, Math.round(item.durationSec || 0));
      updateUserData((prev) => ({
        ...prev,
        quizHistory: [item, ...prev.quizHistory].slice(0, 100),
        studySecondsByDate:
          dur > 0
            ? {
                ...(prev.studySecondsByDate || {}),
                [dayIso]: ((prev.studySecondsByDate || {})[dayIso] || 0) + dur,
              }
            : prev.studySecondsByDate || {},
      }));
    },
    [updateUserData]
  );

  const applyReminder = useCallback(
    async (settings: AppSettings, target: TargetJlptConfig) => {
      const st = wordStatsByLevel[target.level];
      const daysLeft = calcDaysLeft(target.targetDate);
      const autoPace = calcAutoPace(Math.max(0, st.total - st.learned), daysLeft);
      const dailyGoal = Math.max(1, target.customPace ?? (autoPace || 15));
      const res = await syncDailyReminder({
        enabled: settings.reminderEnabled,
        time: settings.reminderTime,
        sessions: settings.reminderSessions,
        targetLevel: target.level,
        daysLeft,
        dailyGoal,
      });
      setReminderMessage(res.message);
      return res;
    },
    [wordStatsByLevel]
  );

  const handleSaveTarget = useCallback(
    async (cfg: TargetJlptConfig) => {
      updateUserData((prev) => ({ ...prev, targetJlpt: cfg }));
      showToast(`Target JLPT ${cfg.level.toUpperCase()} disimpan!`);
      if (userData.settings.reminderEnabled) {
        await applyReminder(userData.settings, cfg);
      }
    },
    [updateUserData, userData.settings, applyReminder, showToast]
  );

  const handleQuickChangeTargetLevel = useCallback(
    async (lv: JlptLevel) => {
      if (lv === userData.targetJlpt.level) return;
      const nextCfg: TargetJlptConfig = {
        ...userData.targetJlpt,
        level: lv,
        customPace: null,
      };
      updateUserData((prev) => ({ ...prev, targetJlpt: nextCfg }));
      showToast(`Target diubah ke JLPT ${lv.toUpperCase()}`);
      if (userData.settings.reminderEnabled) {
        await applyReminder(userData.settings, nextCfg);
      }
    },
    [userData.targetJlpt, userData.settings, updateUserData, applyReminder, showToast]
  );

  const handleToggleScheduleTask = useCallback(
    (taskKey: string, childSlotIds?: string[]) => {
      updateUserData((prev) => {
        const nextMap = { ...(prev.scheduleDone || {}) };
        const willCheck = !nextMap[taskKey];
        if (willCheck) {
          nextMap[taskKey] = true;
        } else {
          delete nextMap[taskKey];
        }
        // Keep dynamic Kotoba session / Bunpou item sub-checkboxes in sync when parent task is toggled
        if (childSlotIds && childSlotIds.length > 0) {
          if (willCheck) {
            for (const slotId of childSlotIds) {
              nextMap[`${taskKey}_${slotId}`] = true;
            }
          } else {
            const prefix = `${taskKey}_`;
            for (const k of Object.keys(nextMap)) {
              if (k.startsWith(prefix)) delete nextMap[k];
            }
          }
        } else if (!willCheck && /_kt_[ab][12]$/.test(taskKey)) {
          const prefix = `${taskKey}_`;
          for (const k of Object.keys(nextMap)) {
            if (k.startsWith(prefix)) delete nextMap[k];
          }
        }
        return { ...prev, scheduleDone: nextMap };
      });
    },
    [updateUserData]
  );

  const handleToggleKotobaSession = useCallback(
    (parentTaskKey: string, slotId: string, allSlotIds: string[]) => {
      updateUserData((prev) => {
        const nextMap = { ...(prev.scheduleDone || {}) };
        const childKey = `${parentTaskKey}_${slotId}`;
        if (nextMap[childKey]) {
          delete nextMap[childKey];
        } else {
          nextMap[childKey] = true;
        }
        const allDone =
          allSlotIds.length > 0 &&
          allSlotIds.every((id) => Boolean(nextMap[`${parentTaskKey}_${id}`]));
        if (allDone) nextMap[parentTaskKey] = true;
        else delete nextMap[parentTaskKey];
        return { ...prev, scheduleDone: nextMap };
      });
    },
    [updateUserData]
  );

  const handleExecuteScheduleAction = useCallback(
    async (action: ScheduleAction) => {
      setLevel(targetLevel);
      if (action.kind === 'kotoba') {
        await loadKotobaDataset(targetDatasetKey);
        setSelectedDay(action.day);
        setKotobaSessionFilter(action.range ? { day: action.day, ...action.range } : null);
        setBunpouTargetScope(null);
        setMode('kotoba');
        setActiveTab('kotoba');
        window.scrollTo({ top: 0, behavior: 'auto' });
      } else if (action.kind === 'flashcard-part') {
        const ds = await loadKotobaDataset(targetDatasetKey);
        if (!ds) return;
        const allWords = ds.days[String(action.day)] || [];
        const partWords = getPartWords(allWords, action.part);
        if (!partWords.length) return;
        const progress = flashcardMapsRef.current[targetDatasetKey] || {};
        const startIdx = Math.max(
          0,
          findNextDueIndex(partWords, progress, action.day, action.part)
        );
        setFlashcardState({
          dataset: targetDatasetKey,
          day: action.day,
          words: partWords,
          initialIndex: startIdx,
          initialFlipped: false,
          title: `${(ds.dayLabel || 'Hari').toUpperCase()} ${
            action.day + (ds.dayOffset || 0)
          } · PART ${action.part}`,
          srsMode: true,
          part: action.part,
        });
      } else if (action.kind === 'flashcard-day') {
        await loadKotobaDataset(targetDatasetKey);
        setFlashcardDashboardDay(action.day);
        setShowFlashcardDashboard(true);
      } else if (action.kind === 'flashcard-picker') {
        await loadKotobaDataset(targetDatasetKey);
        setFlashcardDashboardDay(null);
        setShowFlashcardDashboard(true);
      } else if (action.kind === 'bunpou-chapter') {
        await loadBunpouDataset(targetLevel);
        setMode('bunpou');
        setBunpouChapter(action.chapterNum);
        setBunpouGrammarId(action.grammarId ?? null);
        if (action.scopedGrammarIds && action.scopedGrammarIds.length > 0) {
          setBunpouTargetScope({
            chapterNum: action.chapterNum,
            grammarIds: action.scopedGrammarIds,
            label: action.scopeLabel || `Bab ${action.chapterNum}`,
            taskKey: action.taskKey,
          });
        } else {
          setBunpouTargetScope(null);
        }
        setActiveTab('bunpou');
        window.scrollTo({ top: 0, behavior: 'auto' });
      } else if (action.kind === 'simulasi') {
        await loadKotobaDataset(targetDatasetKey);
        if (action.day !== undefined) {
          setSimSelectedDay(action.day);
        }
        setBunpouTargetScope(null);
        setSimSubTab(action.subTab || 'ujian');
        setActiveTab('simulasi');
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    [targetLevel, targetDatasetKey, loadKotobaDataset, loadBunpouDataset]
  );

  const handleUpdateSettings = useCallback(
    async (partial: Partial<AppSettings>) => {
      const nextSettings: AppSettings = { ...userData.settings, ...partial };
      updateUserData((prev) => ({ ...prev, settings: nextSettings }));
      if (
        partial.reminderEnabled !== undefined ||
        partial.reminderTime !== undefined ||
        partial.reminderSessions !== undefined
      ) {
        const res = await applyReminder(nextSettings, userData.targetJlpt);
        showToast(res.message);
      }
    },
    [userData.settings, userData.targetJlpt, updateUserData, applyReminder, showToast]
  );

  const handleLoginSuccess = useCallback(
    (username: string) => {
      setStoredUser(username);
      setCurrentUser(username);
      setLearnedMaps({
        n2: loadLocalLearned('n2', username),
        n3: loadLocalLearned('n3', username),
        'n4-minna': loadLocalLearned('n4-minna', username),
        'n4-egg': loadLocalLearned('n4-egg', username),
      });
      setFlashcardMaps({
        n2: loadLocalFlashcard('n2', username),
        n3: loadLocalFlashcard('n3', username),
        'n4-minna': loadLocalFlashcard('n4-minna', username),
        'n4-egg': loadLocalFlashcard('n4-egg', username),
      });
      setUserData(loadLocalApkData(username));
      showToast(`Berhasil login sebagai ${getAccountLabel(username)}!`);
    },
    [showToast]
  );

  const handleLogout = useCallback(() => {
    setStoredUser('');
    setCurrentUser('');
    setSyncStatus('Belum login (tersimpan lokal di HP)');
    setLearnedMaps({
      n2: loadLocalLearned('n2', ''),
      n3: loadLocalLearned('n3', ''),
      'n4-minna': loadLocalLearned('n4-minna', ''),
      'n4-egg': loadLocalLearned('n4-egg', ''),
    });
    setFlashcardMaps({
      n2: loadLocalFlashcard('n2', ''),
      n3: loadLocalFlashcard('n3', ''),
      'n4-minna': loadLocalFlashcard('n4-minna', ''),
      'n4-egg': loadLocalFlashcard('n4-egg', ''),
    });
    setUserData(loadLocalApkData(''));
    showToast('Keluar dari akun.');
  }, [showToast]);

  const handleRateFlashcardSrs = useCallback(
    (dk: DatasetKey, day: number, part: 1 | 2, wordNo: number, rating: SrsRating) => {
      const key = getFlashcardKey(day, part, wordNo);
      const curMap = flashcardMapsRef.current[dk] || {};
      const nextItem = computeNextSrsState(curMap[key] || null, rating);
      const nextMap = { ...curMap, [key]: nextItem };
      flashcardMapsRef.current = { ...flashcardMapsRef.current, [dk]: nextMap };
      setFlashcardMaps((prev) => ({ ...prev, [dk]: nextMap }));
      pushFlashcardDebounced(dk, currentUser, nextMap);
    },
    [currentUser]
  );

  const handleResetFlashcardPart = useCallback(
    (dk: DatasetKey, day: number, part: 1 | 2) => {
      const curMap = flashcardMapsRef.current[dk] || {};
      const nextMap = resetPartInProgress(curMap, day, part);
      flashcardMapsRef.current = { ...flashcardMapsRef.current, [dk]: nextMap };
      setFlashcardMaps((prev) => ({ ...prev, [dk]: nextMap }));
      pushFlashcardDebounced(dk, currentUser, nextMap);
      showToast('Part berhasil direset.');
    },
    [currentUser, showToast]
  );

  const handleStartFlashcardPart = useCallback(
    (day: number, part: 1 | 2) => {
      const ds = kotobaCache.current[datasetKey];
      if (!ds) return;
      const allWords = ds.days[String(day)] || [];
      const partWords = getPartWords(allWords, part);
      if (!partWords.length) return;
      const progress = flashcardMapsRef.current[datasetKey] || {};
      const startIdx = Math.max(0, findNextDueIndex(partWords, progress, day, part));
      setFlashcardState({
        dataset: datasetKey,
        day,
        words: partWords,
        initialIndex: startIdx,
        initialFlipped: false,
        title: `${(ds.dayLabel || 'Hari').toUpperCase()} ${day + (ds.dayOffset || 0)} · PART ${part}`,
        srsMode: true,
        part,
      });
    },
    [datasetKey]
  );

  // Open Kotoba row -> Flashcard BACK side (contoh kalimat)
  const openKotobaWordExamples = useCallback(
    async (dk: DatasetKey, day: number, no: number) => {
      const ds = await loadKotobaDataset(dk);
      if (!ds) return;
      const words = ds.days[String(day)] || [];
      const idx = Math.max(
        0,
        words.findIndex((w) => w.no === no)
      );
      setKotobaSessionFilter(null);
      setShowSearchModal(false);
      setFlashcardState({
        dataset: dk,
        day,
        words,
        initialIndex: idx,
        initialFlipped: true, // Always open back side (contoh kalimat)!
        title: `${ds.level.toUpperCase()} · ${ds.dayLabel} ${day + ds.dayOffset}`,
      });
    },
    [loadKotobaDataset]
  );

  const openDifficultFlashcard = useCallback(async () => {
    const list = Object.values(userData.difficultWords).sort(
      (a, b) => b.updatedAt - a.updatedAt
    );
    if (!list.length) return;
    // Ensure datasets are loaded so examples show up on back side
    await Promise.all(ALL_DATASETS.map((dk) => loadKotobaDataset(dk)));
    const words: KotobaWord[] = list.map((d) => {
      const found = kotobaCache.current[d.dataset]?.days[String(d.day)]?.find(
        (w) => w.no === d.no
      );
      return (
        found || {
          no: d.no,
          word: d.word,
          reading: d.reading,
          meaning: d.meaning,
          examples: [],
        }
      );
    });
    setFlashcardState({
      dataset: list[0].dataset,
      day: list[0].day,
      words,
      initialIndex: 0,
      initialFlipped: false,
      title: `Daftar Kata Sulit (${words.length})`,
      isDifficultDeck: true,
      difficultKeys: list.map((x) => x.key),
    });
  }, [userData.difficultWords, loadKotobaDataset]);

  const isActiveKotobaSessionDone = Boolean(
    kotobaSessionFilter?.taskKey &&
      (kotobaSessionFilter.slotId
        ? userData.scheduleDone?.[`${kotobaSessionFilter.taskKey}_${kotobaSessionFilter.slotId}`]
        : userData.scheduleDone?.[kotobaSessionFilter.taskKey])
  );

  // Dynamic header title
  const headerTitle =
    activeTab === 'target'
      ? 'TARGET JLPT'
      : activeTab === 'simulasi'
        ? `SIMULASI ${level.toUpperCase()}`
        : activeTab === 'bunpou' || mode === 'bunpou'
          ? `BUNPOU ${level.toUpperCase()}`
          : `KOTOBA ${level.toUpperCase()}`;

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-[var(--ink-body)]">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 bg-canvas border-b border-line px-[14px] pt-3 pb-2 safe-top flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-[19px] font-bold text-ink leading-tight tracking-[-0.02em] truncate">
            {headerTitle}
          </h1>
          <p className="text-[11px] text-muted leading-tight truncate">
            {currentUser ? `Halo, ${getAccountLabel(currentUser)} · Stray Study` : 'Stray Study Nihongo'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSearchModal(true)}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-surface border border-line text-ink active:scale-95 transition"
            aria-label="Pencarian global"
          >
            <Search className="w-[16px] h-[16px]" strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={() => (currentUser ? syncAllFromCloud(currentUser) : setShowSettingsModal(true))}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-surface border border-line text-ink active:scale-95 transition"
            aria-label="Status sinkronisasi cloud"
          >
            <Cloud
              className={`w-[16px] h-[16px] ${
                currentUser ? 'text-primary' : 'text-muted'
              } ${isSyncing ? 'animate-pulse' : ''}`}
              strokeWidth={2}
            />
          </button>
          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-navy text-navy-text text-[11px] font-bold active:scale-95 transition"
            aria-label="Akun dan pengaturan"
          >
            {currentUser ? getAccountLabel(currentUser).slice(0, 2).toUpperCase() : <User className="w-[16px] h-[16px]" strokeWidth={2} />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-[calc(104px+env(safe-area-inset-bottom))]">
        {activeTab === 'beranda' && (
          <HomeView
            mode={mode}
            level={level}
            n4Mode={n4Mode}
            datasetKey={datasetKey}
            kotobaData={activeKotoba}
            bunpouData={activeBunpou}
            learnedMap={activeLearned}
            targetConfig={userData.targetJlpt}
            targetStats={targetStats}
            todayLearnedCount={todayLearnedCount}
            dailySessionWords={dailySessionWords}
            flashcardMasteredCount={flashcardMasteredCount}
            difficultCount={Object.keys(userData.difficultWords).length}
            historyCount={userData.quizHistory.length}
            onChangeMode={(m) => setMode(m)}
            onChangeLevel={(lv) => {
              setLevel(lv);
              setSelectedDay(1);
              setKotobaSessionFilter(null);
              setBunpouChapter(null);
              setBunpouGrammarId(null);
              setBunpouTargetScope(null);
            }}
            onChangeN4Mode={(m) => {
              setN4Mode(m);
              setSelectedDay(1);
              setKotobaSessionFilter(null);
            }}
            onLockedTap={(lv) =>
              showToast(`Materi ${lv} belum dibuat — segera hadir!`)
            }
            onOpenTargetModal={() => setActiveTab('target')}
            onOpenFlashcardPicker={() => {
              setFlashcardDashboardDay(null);
              setShowFlashcardDashboard(true);
            }}
            onOpenDay={(dNum) => {
              setSelectedDay(dNum);
              setKotobaSessionFilter(null);
              setMode('kotoba');
              setActiveTab('kotoba');
            }}
            onOpenBunpouChapter={(chNum) => {
              setMode('bunpou');
              setBunpouChapter(chNum);
              setBunpouGrammarId(null);
              setBunpouTargetScope(null);
              setActiveTab('bunpou');
            }}
            onOpenDifficult={() => {
              setSimSubTab('sulit');
              setActiveTab('simulasi');
            }}
            onOpenHistory={() => {
              setSimSubTab('riwayat');
              setActiveTab('simulasi');
            }}
          />
        )}

        {activeTab === 'kotoba' && (
          <KotobaView
            datasetKey={datasetKey}
            data={activeKotoba}
            selectedDay={selectedDay}
            learnedMap={activeLearned}
            difficultKeys={difficultKeys}
            ttsRate={userData.settings.ttsRate}
            sessionFilter={kotobaSessionFilter}
            isSessionDone={isActiveKotobaSessionDone}
            onChangeDay={(d) => {
              setSelectedDay(d);
              setKotobaSessionFilter(null);
            }}
            onToggleLearned={(day, no) => toggleLearned(datasetKey, day, no)}
            onOpenWordExamples={(words, idx, day) =>
              setFlashcardState({
                dataset: datasetKey,
                day,
                words,
                initialIndex: idx,
                initialFlipped: true, // CRITICAL: directly show contoh kalimat (back side)!
                title: `${level.toUpperCase()} · ${activeKotoba?.dayLabel || 'Hari'} ${
                  day + (activeKotoba?.dayOffset || 0)
                }`,
              })
            }
            onOpenDayFlashcard={(_words, day) => {
              setFlashcardDashboardDay(day);
              setShowFlashcardDashboard(true);
            }}
            onOpenSessionFlashcard={(words, day, title, part) => {
              if (!words.length) return;
              const progress = flashcardMapsRef.current[datasetKey] || {};
              const startIdx = Math.max(0, findNextDueIndex(words, progress, day, part));
              setFlashcardState({
                dataset: datasetKey,
                day,
                words,
                initialIndex: startIdx,
                initialFlipped: false,
                title: `${level.toUpperCase()} · ${title}`,
                srsMode: true,
                part,
              });
            }}
            onClearSessionFilter={() => setKotobaSessionFilter(null)}
            onBackToTarget={() => {
              setTargetSubTab('jadwal');
              setTargetSubTabReqKey((k) => k + 1);
              setActiveTab('target');
            }}
            onToggleSessionDone={() => {
              if (!kotobaSessionFilter?.taskKey) return;
              if (kotobaSessionFilter.slotId && kotobaSessionFilter.allSlotIds) {
                handleToggleKotobaSession(
                  kotobaSessionFilter.taskKey,
                  kotobaSessionFilter.slotId,
                  kotobaSessionFilter.allSlotIds
                );
              } else {
                handleToggleScheduleTask(kotobaSessionFilter.taskKey);
              }
            }}
            onOpenGlobalSearch={() => setShowSearchModal(true)}
          />
        )}

        {activeTab === 'bunpou' && (
          <BunpouView
            level={level}
            data={activeBunpou}
            selectedChapter={bunpouChapter}
            selectedGrammarId={bunpouGrammarId}
            ttsRate={userData.settings.ttsRate}
            targetScope={bunpouTargetScope}
            scheduleDone={userData.scheduleDone || {}}
            onChangeLevel={(lv) => {
              setLevel(lv);
              setBunpouChapter(null);
              setBunpouGrammarId(null);
              setBunpouTargetScope(null);
            }}
            onSelectChapter={(ch) => {
              if (ch !== bunpouTargetScope?.chapterNum) {
                setBunpouTargetScope(null);
              }
              setBunpouChapter(ch);
            }}
            onSelectGrammar={(gid) => setBunpouGrammarId(gid)}
            onToggleTargetGrammarDone={(grammarId) => {
              if (!bunpouTargetScope?.taskKey) return;
              const allSubIds = bunpouTargetScope.grammarIds.map((id) => `g${id}`);
              handleToggleKotobaSession(
                bunpouTargetScope.taskKey,
                `g${grammarId}`,
                allSubIds
              );
            }}
            onCompleteTargetGrammarAndReturn={(grammarId) => {
              if (bunpouTargetScope?.taskKey) {
                const taskKey = bunpouTargetScope.taskKey;
                const allSubIds = bunpouTargetScope.grammarIds.map((id) => `g${id}`);
                const childKey = `${taskKey}_g${grammarId}`;
                updateUserData((prev) => {
                  const nextMap = { ...(prev.scheduleDone || {}) };
                  nextMap[childKey] = true;
                  const allDone =
                    allSubIds.length > 0 &&
                    allSubIds.every((id) => Boolean(nextMap[`${taskKey}_${id}`]));
                  if (allDone) nextMap[taskKey] = true;
                  return { ...prev, scheduleDone: nextMap };
                });
              }
              setTargetSubTab('jadwal');
              setTargetSubTabReqKey((k) => k + 1);
              setActiveTab('target');
            }}
            onBackToTarget={() => {
              setTargetSubTab('jadwal');
              setTargetSubTabReqKey((k) => k + 1);
              setActiveTab('target');
            }}
            onSaveQuizHistory={saveQuizHistory}
          />
        )}

        {activeTab === 'simulasi' && (
          <SimulasiView
            datasetKey={datasetKey}
            data={activeKotoba}
            difficultWords={userData.difficultWords}
            quizHistory={userData.quizHistory}
            ttsRate={userData.settings.ttsRate}
            initialSubTab={simSubTab}
            initialDay={simSelectedDay}
            onSaveQuizHistory={saveQuizHistory}
            onAddDifficult={markDifficult}
            onRemoveDifficult={removeDifficult}
            onLaunchDifficultFlashcard={openDifficultFlashcard}
            onOpenWordFromDifficult={(item: DifficultWord) =>
              openKotobaWordExamples(item.dataset, item.day, item.no)
            }
          />
        )}

        {activeTab === 'target' && (
          <TargetView
            currentConfig={userData.targetJlpt}
            wordStatsByLevel={wordStatsByLevel}
            todayLearnedCount={todayLearnedCount}
            settings={userData.settings}
            reminderMessage={reminderMessage}
            targetKotobaData={targetKotoba}
            targetBunpouData={targetBunpou}
            targetLearnedMap={targetLearnedMap}
            targetFlashcardMastered={targetFlashcardMastered}
            quizHistory={userData.quizHistory}
            dailyLearned={userData.dailyLearned}
            studySecondsByDate={userData.studySecondsByDate || {}}
            difficultCount={Object.keys(userData.difficultWords).length}
            scheduleDone={userData.scheduleDone || {}}
            timer={timerControls}
            initialSubTab={targetSubTab}
            subTabRequestKey={targetSubTabReqKey}
            onSave={handleSaveTarget}
            onQuickChangeLevel={handleQuickChangeTargetLevel}
            onUpdateSettings={handleUpdateSettings}
            onToggleScheduleTask={handleToggleScheduleTask}
            onToggleKotobaSession={handleToggleKotobaSession}
            onExecuteScheduleAction={handleExecuteScheduleAction}
          />
        )}
      </main>

      {/* Floating Mini Timer Pill when timer runs outside Target tab */}
      {timerRunning && activeTab !== 'target' && (() => {
        const displaySec =
          timerMode === 'countdown'
            ? Math.max(0, timerPresetMin * 60 - timerElapsedSec)
            : timerElapsedSec;
        const mm = String(Math.floor(displaySec / 60)).padStart(2, '0');
        const ss = String(displaySec % 60).padStart(2, '0');
        const matchedSlot = (userData.settings.reminderSessions || []).find(
          (s) => s.id === timerTag
        );
        const tagText =
          matchedSlot?.label ||
          (timerTag === 'bunpou'
            ? 'Bunpou'
            : timerTag === 'fukushu'
              ? 'Fukushu'
              : 'Fokus');
        return (
          <button
            type="button"
            onClick={() => {
              setTargetSubTab('stat');
              setTargetSubTabReqKey((k) => k + 1);
              setActiveTab('target');
            }}
            aria-label="Timer belajar sedang berjalan"
            className="fixed bottom-[calc(88px+env(safe-area-inset-bottom))] right-3 z-30 px-3 py-1.5 rounded-full bg-navy text-navy-text shadow-lg border border-line flex items-center gap-1.5 text-xs font-extrabold tabular-nums active:scale-95 transition"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>
              {mm}:{ss}
            </span>
            <span className="text-[10px] font-bold opacity-85">{tagText}</span>
          </button>
        );
      })()}

      {/* Dribbble Floating Rounded Pill Bottom Dock */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-30 pointer-events-none px-2.5 pb-[max(8px,env(safe-area-inset-bottom))]"
        aria-label="Navigasi utama"
      >
        <div className="pointer-events-auto mx-auto max-w-[460px] rounded-[24px] p-1.5 border bg-[var(--dock-bg)] border-[var(--dock-border)] shadow-[var(--dock-shadow)]">
          <div className="grid grid-cols-5 gap-0.5 h-[54px]">
            {(
              [
                ['beranda', 'Beranda', Home],
                ['kotoba', 'Kotoba', BookOpen],
                ['bunpou', 'Bunpou', Languages],
                ['simulasi', 'Simulasi', Trophy],
                ['target', 'Target', Target],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (id === 'simulasi') setSimSubTab('ujian');
                    setActiveTab(id);
                  }}
                  className={`rounded-[18px] flex flex-col items-center justify-center gap-0.5 min-w-0 transition-all active:scale-95 ${
                    active
                      ? 'bg-[var(--dock-active-bg)] text-[var(--dock-active-ink)]'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <Icon
                    className="w-[18px] h-[18px] shrink-0"
                    strokeWidth={active ? 2.2 : 1.8}
                  />
                  <span
                    className={`text-[10px] leading-none whitespace-nowrap ${
                      active ? 'font-bold' : 'font-medium'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Toast */}
      {toast && (
        <div className="fixed top-[72px] left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-full bg-navy text-navy-text text-xs font-semibold shadow-lg whitespace-nowrap max-w-[92vw] truncate pointer-events-none">
          {toast}
        </div>
      )}

      {/* Modals */}
      {showFlashcardDashboard && (
        <FlashcardDashboardModal
          datasetKey={datasetKey}
          data={activeKotoba}
          progress={activeFlashcardProgress}
          selectedDay={flashcardDashboardDay}
          onSelectDay={setFlashcardDashboardDay}
          onStartPart={handleStartFlashcardPart}
          onClose={() => {
            setShowFlashcardDashboard(false);
            setFlashcardDashboardDay(null);
          }}
        />
      )}

      {flashcardState && (
        <FlashcardModal
          state={flashcardState}
          ttsRate={userData.settings.ttsRate}
          flashcardProgress={flashcardMaps[flashcardState.dataset] || {}}
          isWordLearned={isWordLearned}
          onToggleLearned={toggleLearned}
          onMarkDifficult={markDifficult}
          onRemoveDifficult={removeDifficult}
          onRateSrs={handleRateFlashcardSrs}
          onResetPart={handleResetFlashcardPart}
          onClose={() => setFlashcardState(null)}
        />
      )}

      {showSearchModal && (
        <GlobalSearchModal
          index={searchIndex}
          ttsRate={userData.settings.ttsRate}
          onSelectKotoba={(ds, day, no) => openKotobaWordExamples(ds, day, no)}
          onSelectBunpou={async (lv, chNum, gid) => {
            await loadBunpouDataset(lv);
            setLevel(lv);
            setMode('bunpou');
            setBunpouChapter(chNum);
            setBunpouGrammarId(gid);
            setShowSearchModal(false);
            setActiveTab('bunpou');
          }}
          onClose={() => setShowSearchModal(false)}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          currentUser={currentUser}
          syncStatus={syncStatus}
          isSyncing={isSyncing}
          settings={userData.settings}
          reminderMessage={reminderMessage}
          onLoginSuccess={handleLoginSuccess}
          onLogout={handleLogout}
          onManualSync={() => syncAllFromCloud(currentUser)}
          onUpdateSettings={handleUpdateSettings}
          onClose={() => setShowSettingsModal(false)}
        />
      )}
    </div>
  );
}

export default App;
