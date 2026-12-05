"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ListMusic,
  Loader2,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  Volume2,
} from "lucide-react";
import {
  formatAyahCount,
  formatRevelationType,
  getSurahRuMeaning,
  getSurahRuName,
  LAST_READ_SURAH_KEY,
  type LastReadSurah,
} from "@/src/data/surahs-ru";
import { useSettings, type FontSizeType } from "@/src/context/SettingsContext";
import ScrollRevealTranslation from "@/components/ScrollRevealTranslation";
import TajweedLiveTutor from "@/src/components/TajweedLiveTutor";

interface MergedAyah {
  number: number;
  numberInSurah: number;
  arabic: string;
  translation: string;
  audio: string;
}

interface SurahDetails {
  number: number;
  name: string;
  englishName: string;
  englishNameTranslation: string;
  revelationType: string;
  numberOfAyahs: number;
  ayahs: MergedAyah[];
}

const OFFLINE_CACHE_NAME = "musafir-offline-v1";
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";

interface LocalSurahJson {
  number: number;
  name: string;
  englishName: string;
  englishNameTranslation: string;
  revelationType: string;
  numberOfAyahs: number;
  ayahs: Array<{
    number: number;
    numberInSurah: number;
    arabic: string;
    translation: string;
    audio?: string;
  }>;
}

type ReciterId = "alafasy" | "sowaid";
type RepeatMode = "off" | "ayah" | "surah";

const RECITERS: { id: ReciterId; label: string; baseUrl: string }[] = [
  {
    id: "alafasy",
    label: "Мишари аль-Афаси",
    baseUrl: "https://everyayah.com/data/Alafasy_128kbps/",
  },
  {
    id: "sowaid",
    label: "Айман Сувейд",
    baseUrl: "https://everyayah.com/data/Ayman_Sowaid_64kbps/",
  },
];

const PLAYBACK_RATES = [1, 1.25, 1.5, 2, 3] as const;

/** Формирование ссылки на EveryAyah CDN строго по формату 3-digit surah + 3-digit ayah */
function getAyahAudioUrl(
  surahNumber: number,
  ayahNumberInSurah: number,
  reciterId: ReciterId = "alafasy"
): string {
  const reciter = RECITERS.find((r) => r.id === reciterId) ?? RECITERS[0];
  const surahPad = String(surahNumber).padStart(3, "0");
  const ayahPad = String(ayahNumberInSurah).padStart(3, "0");
  return `${reciter.baseUrl}${surahPad}${ayahPad}.mp3`;
}

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function buildSurahDetailsFromLocal(raw: LocalSurahJson): SurahDetails {
  return {
    number: raw.number,
    name: raw.name,
    englishName: raw.englishName,
    englishNameTranslation: raw.englishNameTranslation,
    revelationType: raw.revelationType,
    numberOfAyahs: raw.numberOfAyahs || raw.ayahs.length,
    ayahs: raw.ayahs.map((a) => ({
      number: a.number,
      numberInSurah: a.numberInSurah,
      arabic: a.arabic,
      translation: a.translation,
      audio: getAyahAudioUrl(raw.number, a.numberInSurah),
    })),
  };
}

/** Фоновое сохранение одного аудиофайла в Cache API без блокировки воспроизведения */
async function cacheAudioInBackground(audioUrl: string) {
  if (!audioUrl || typeof window === "undefined" || !("caches" in window)) return;
  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const existing = await cache.match(audioUrl);
    if (existing) return;

    try {
      const res = await fetch(audioUrl, { mode: "cors" });
      if (res.ok) {
        await cache.put(audioUrl, res);
        return;
      }
    } catch {
      const opaqueRes = await fetch(audioUrl, { mode: "no-cors" });
      await cache.put(audioUrl, opaqueRes);
    }
  } catch {
    /* оффлайн или ошибка сети — игнорируем */
  }
}

/** Фоновое сохранение всех аудиофайлов суры в Cache API при нажатии «Слушать» */
async function cacheSurahAudioInBackground(details: SurahDetails) {
  if (typeof window === "undefined" || !("caches" in window)) return;
  const urls = details.ayahs.map((a) => a.audio).filter(Boolean);
  const BATCH_SIZE = 3;
  for (let i = 0; i < urls.length; i += BATCH_SIZE) {
    await Promise.allSettled(urls.slice(i, i + BATCH_SIZE).map((u) => cacheAudioInBackground(u)));
  }
}

const FONT_SIZES: { key: FontSizeType; label: string; className: string }[] = [
  { key: "sm", label: "Мелкий", className: "text-[1.45rem] leading-[2.15]" },
  { key: "md", label: "Средний", className: "text-[1.8rem] leading-[2.25]" },
  { key: "lg", label: "Крупный", className: "text-[2.2rem] leading-[2.35]" },
];

type TranslatorMode = "kuliev" | "abuadel" | "osmanov" | "all" | "arabic";

interface ExtraTranslations {
  abuadel: string[];
  osmanov: string[];
}

const TRANSLATOR_STORAGE_KEY = "noor:quran-translator";
const TRANSLATOR_OPTIONS: { id: TranslatorMode; label: string }[] = [
  { id: "kuliev", label: "Кулиев" },
  { id: "abuadel", label: "Абу Адель" },
  { id: "osmanov", label: "Османов" },
  { id: "all", label: "Все" },
  { id: "arabic", label: "Только арабский" },
];

export default function SurahReaderPage() {
  const params = useParams<{ id: string }>();
  const surahId = Number(params?.id);

  const { settings, updateSetting } = useSettings();
  const isDark = settings.theme === "dark";

  const [surah, setSurah] = useState<SurahDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<string | null>(null);

  // Состояние выбора переводчика Корана
  const [translator, setTranslator] = useState<TranslatorMode>("kuliev");
  const [extraTranslations, setExtraTranslations] = useState<ExtraTranslations | null>(null);
  const [tutorAyah, setTutorAyah] = useState<number | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(TRANSLATOR_STORAGE_KEY) as TranslatorMode | null;
      if (saved && TRANSLATOR_OPTIONS.some((opt) => opt.id === saved)) {
        setTranslator(saved);
      } else if (!settings.showTranslation) {
        setTranslator("arabic");
      }
    } catch {
      /* ignore localStorage error */
    }
  }, [settings.showTranslation]);

  const handleTranslatorChange = useCallback((nextMode: TranslatorMode) => {
    setTranslator(nextMode);
    try {
      localStorage.setItem(TRANSLATOR_STORAGE_KEY, nextMode);
    } catch {
      /* ignore localStorage error */
    }
  }, []);

  useEffect(() => {
    if (!surahId || surahId < 1 || surahId > 114) return;
    let cancelled = false;
    const cacheKey = `noor:surah-translations:${surahId}`;

    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as ExtraTranslations;
        if (Array.isArray(parsed?.abuadel) && Array.isArray(parsed?.osmanov)) {
          setExtraTranslations(parsed);
        }
      }
    } catch {
      /* ignore */
    }

    const loadExtra = async () => {
      try {
        const localUrl = `${BASE_PATH}/data/translations/${surahId}.json`;
        const res = await fetch(localUrl);
        if (res.ok) {
          const json = (await res.json()) as ExtraTranslations;
          if (!cancelled && Array.isArray(json?.abuadel) && Array.isArray(json?.osmanov)) {
            setExtraTranslations(json);
            try {
              localStorage.setItem(cacheKey, JSON.stringify(json));
            } catch {
              /* ignore */
            }
            return;
          }
        }
      } catch {
        /* fallback to external API */
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      try {
        const apiRes = await fetch(
          `https://api.alquran.cloud/v1/surah/${surahId}/editions/ru.abuadel,ru.osmanov`,
          { signal: controller.signal }
        );
        if (!apiRes.ok) return;
        const apiJson = await apiRes.json();
        const editions = apiJson?.data as Array<{
          edition?: { identifier?: string };
          ayahs: Array<{ text: string }>;
        }>;
        if (!Array.isArray(editions) || editions.length < 2) return;
        const abuadelEd =
          editions.find((e) => e.edition?.identifier === "ru.abuadel") ?? editions[0];
        const osmanovEd =
          editions.find((e) => e.edition?.identifier === "ru.osmanov") ?? editions[1];
        const payload: ExtraTranslations = {
          abuadel: abuadelEd.ayahs.map((a) => a.text),
          osmanov: osmanovEd.ayahs.map((a) => a.text),
        };
        if (!cancelled) {
          setExtraTranslations(payload);
          try {
            localStorage.setItem(cacheKey, JSON.stringify(payload));
          } catch {
            /* ignore */
          }
        }
      } catch {
        /* ignore offline error */
      } finally {
        clearTimeout(timer);
      }
    };

    void loadExtra();
    return () => {
      cancelled = true;
    };
  }, [surahId]);

  // Состояние аудиоплеера
  const [activeAyah, setActiveAyah] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [playAll, setPlayAll] = useState(false);
  const [audioToast, setAudioToast] = useState<string | null>(null);
  const [selectedReciter, setSelectedReciter] = useState<ReciterId>("alafasy");
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>("off");
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playAllRef = useRef(playAll);
  playAllRef.current = playAll;
  const surahRef = useRef<SurahDetails | null>(null);
  surahRef.current = surah;
  const activeAyahRef = useRef<number | null>(null);
  activeAyahRef.current = activeAyah;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const reciterRef = useRef<ReciterId>(selectedReciter);
  reciterRef.current = selectedReciter;
  const playbackRateRef = useRef<number>(playbackRate);
  playbackRateRef.current = playbackRate;
  const repeatModeRef = useRef<RepeatMode>(repeatMode);
  repeatModeRef.current = repeatMode;
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);

  const showAudioToast = useCallback((msg = "Не удалось воспроизвести аудио") => {
    setAudioToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setAudioToast(null);
    }, 3500);
  }, []);

  // Сохранение последней прочитанной суры в localStorage
  const saveLastRead = useCallback((details: SurahDetails, ayahNum?: number) => {
    const payload: LastReadSurah = {
      number: details.number,
      ruName: getSurahRuName(details.number, details.englishName),
      arabicName: details.name,
      englishName: details.englishName,
      ayah: ayahNum,
    };
    localStorage.setItem(LAST_READ_SURAH_KEY, JSON.stringify(payload));
  }, []);

  // Остановка аудио при размонтировании или смене суры
  const stopAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      try {
        audioRef.current.currentTime = 0;
      } catch {
        /* ignore */
      }
      audioRef.current.removeAttribute("src");
      audioRef.current.load();
    }
    setIsPlaying(false);
    setAudioLoading(false);
    setPlayAll(false);
    playAllRef.current = false;
    setCurrentTime(0);
    setDuration(0);
  }, []);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        try {
          audioRef.current.currentTime = 0;
        } catch {
          /* ignore */
        }
        audioRef.current.removeAttribute("src");
      }
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Обработчики событий аудио
  const handleAudioPlaying = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRateRef.current;
    }
    setIsPlaying(true);
    setAudioLoading(false);
  }, []);

  const handleAudioPause = useCallback(() => {
    setIsPlaying(false);
    setAudioLoading(false);
  }, []);

  const handleAudioError = useCallback(() => {
    setIsPlaying(false);
    setAudioLoading(false);
    showAudioToast("Не удалось воспроизвести аудио");
  }, [showAudioToast]);

  const handleTimeUpdate = useCallback(() => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime || 0);
    }
  }, []);

  const handleLoadedMetadata = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRateRef.current;
      const dur = audioRef.current.duration;
      setDuration(Number.isFinite(dur) ? dur : 0);
    }
  }, []);

  // Воспроизведение конкретного аята по его номеру в суре (1..N)
  const playAyah = useCallback(
    async (numberInSurah: number, continuous?: boolean, overrideReciter?: ReciterId) => {
      const currentSurah = surahRef.current;
      if (!currentSurah) return;

      const target = currentSurah.ayahs.find((a) => a.numberInSurah === numberInSurah);
      if (!target) return;

      const audioUrl = getAyahAudioUrl(
        currentSurah.number,
        numberInSurah,
        overrideReciter ?? reciterRef.current
      );

      if (settings.vibration && typeof navigator !== "undefined" && navigator.vibrate) {
        navigator.vibrate(20);
      }

      if (typeof continuous === "boolean") {
        setPlayAll(continuous);
        playAllRef.current = continuous;
      }

      let audio = audioRef.current;
      if (!audio && typeof document !== "undefined") {
        audio = document.getElementById("surah-global-audio") as HTMLAudioElement | null;
        if (audio) {
          audioRef.current = audio;
        }
      }
      if (!audio) {
        audio = new Audio();
        audio.preload = "auto";
        audioRef.current = audio;
      }

      audio.onplaying = handleAudioPlaying;
      audio.onpause = handleAudioPause;
      audio.onerror = handleAudioError;
      audio.ontimeupdate = handleTimeUpdate;
      audio.onloadedmetadata = handleLoadedMetadata;
      audio.ondurationchange = handleLoadedMetadata;
      audio.onended = () => {
        const s = surahRef.current;
        const curr = activeAyahRef.current;
        const mode = repeatModeRef.current;

        if (mode === "ayah" && curr) {
          if (audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.playbackRate = playbackRateRef.current;
            void audioRef.current.play().catch(() => {
              setIsPlaying(false);
              setAudioLoading(false);
            });
          }
          return;
        }

        if ((playAllRef.current || mode === "surah") && s && curr) {
          if (curr < s.numberOfAyahs) {
            void playAyah(curr + 1, playAllRef.current);
            return;
          }
          if (mode === "surah") {
            void playAyah(1, true);
            return;
          }
        }

        setIsPlaying(false);
        setAudioLoading(false);
        setPlayAll(false);
        playAllRef.current = false;
      };

      // Если этот же аят и чтец уже выбраны — переключаем паузу/воспроизведение
      if (activeAyahRef.current === numberInSurah && audio.src === audioUrl) {
        if (isPlayingRef.current) {
          audio.pause();
          setIsPlaying(false);
          setAudioLoading(false);
        } else {
          setAudioLoading(true);
          audio.playbackRate = playbackRateRef.current;
          try {
            await audio.play();
          } catch (err: unknown) {
            const isAbort = err instanceof DOMException && err.name === "AbortError";
            if (!isAbort) {
              setIsPlaying(false);
              setAudioLoading(false);
              showAudioToast("Не удалось воспроизвести аудио");
            }
          }
        }
        return;
      }

      // Переключаемся на новый аят: останавливаем текущий, сбрасываем время в 0
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        /* ignore */
      }
      setCurrentTime(0);
      setDuration(0);

      setActiveAyah(numberInSurah);
      activeAyahRef.current = numberInSurah;
      setAudioLoading(true);
      setIsPlaying(false);

      saveLastRead(currentSurah, numberInSurah);

      // Плавная прокрутка к активному аяту
      const el = document.getElementById(`ayah-${numberInSurah}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }

      audio.src = audioUrl;
      audio.load();
      audio.playbackRate = playbackRateRef.current;

      // Автоматически сохраняем аудиофайл в Cache API для оффлайн-прослушивания
      void cacheAudioInBackground(audioUrl);

      try {
        await audio.play();
      } catch (err: unknown) {
        const isAbort = err instanceof DOMException && err.name === "AbortError";
        if (!isAbort) {
          setIsPlaying(false);
          setAudioLoading(false);
          showAudioToast("Не удалось воспроизвести аудио");
        }
      }
    },
    [
      handleAudioError,
      handleAudioPause,
      handleAudioPlaying,
      handleLoadedMetadata,
      handleTimeUpdate,
      saveLastRead,
      settings.vibration,
      showAudioToast,
    ]
  );

  // Переключение чтеца (Аль-Афаси / Айман Сувейд)
  const handleReciterChange = useCallback(
    (nextReciter: ReciterId) => {
      if (nextReciter === reciterRef.current) return;
      setSelectedReciter(nextReciter);
      reciterRef.current = nextReciter;

      const currAyah = activeAyahRef.current;
      const wasPlaying = isPlayingRef.current;
      if (currAyah && audioRef.current) {
        audioRef.current.pause();
        try {
          audioRef.current.currentTime = 0;
        } catch {
          /* ignore */
        }
        setCurrentTime(0);
        setDuration(0);
        if (wasPlaying) {
          void playAyah(currAyah, playAllRef.current, nextReciter);
        } else if (surahRef.current) {
          audioRef.current.src = getAyahAudioUrl(surahRef.current.number, currAyah, nextReciter);
          audioRef.current.load();
          setIsPlaying(false);
          setAudioLoading(false);
        }
      }
    },
    [playAyah]
  );

  // Переключение скорости воспроизведения (1x -> 1.25x -> 1.5x -> 2x -> 3x)
  const cyclePlaybackRate = useCallback(() => {
    const idx = PLAYBACK_RATES.indexOf(playbackRateRef.current as (typeof PLAYBACK_RATES)[number]);
    const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(nextRate);
    playbackRateRef.current = nextRate;
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  }, []);

  // Переключение режима повтора (выкл -> повтор аята -> повтор суры)
  const cycleRepeatMode = useCallback(() => {
    const order: RepeatMode[] = ["off", "ayah", "surah"];
    const nextMode = order[(order.indexOf(repeatModeRef.current) + 1) % order.length];
    setRepeatMode(nextMode);
    repeatModeRef.current = nextMode;
  }, []);

  // Перемотка ползунком прогресса
  const handleSeek = useCallback((nextTime: number) => {
    setCurrentTime(nextTime);
    if (audioRef.current) {
      try {
        audioRef.current.currentTime = nextTime;
      } catch {
        /* ignore */
      }
    }
  }, []);

  // Кнопка «Слушать всю суру подряд»
  const togglePlayAll = useCallback(() => {
    if (!surah || !surah.ayahs.length) return;

    if (playAll && (isPlaying || audioLoading)) {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      setIsPlaying(false);
      setAudioLoading(false);
      setPlayAll(false);
      playAllRef.current = false;
      return;
    }

    const startFrom = activeAyah ?? 1;
    setPlayAll(true);
    playAllRef.current = true;
    void cacheSurahAudioInBackground(surah);
    void playAyah(startFrom, true);
  }, [activeAyah, audioLoading, isPlaying, playAll, playAyah, surah]);

  // Загрузка суры в трёх редакциях одним запросом
  const loadSurah = useCallback(async () => {
    if (!surahId || surahId < 1 || surahId > 114) {
      setError("Указан некорректный номер суры (допустимо 1–114).");
      setLoading(false);
      return;
    }

    stopAudio();
    setActiveAyah(null);
    setTutorAyah(null);
    setPlayAll(false);
    setLoading(true);
    setError(null);
    setErrorDetails(null);

    const reciter = settings.reciter || "ar.alafasy";
    const lsCacheKey = `noor:surah-details:${surahId}:${reciter}`;
    let cachedDetails: SurahDetails | null = null;
    try {
      const raw = localStorage.getItem(lsCacheKey);
      if (raw) {
        const parsed = JSON.parse(raw) as SurahDetails;
        if (parsed?.number === surahId && Array.isArray(parsed.ayahs) && parsed.ayahs.length > 0) {
          parsed.ayahs = parsed.ayahs.map((a) => ({
            ...a,
            audio: getAyahAudioUrl(parsed.number, a.numberInSurah),
          }));
          cachedDetails = parsed;
          setSurah(parsed);
          setLoading(false);
        }
      }
    } catch {
      /* игнорируем повреждённый кэш */
    }

    // 1. В первую очередь берём текст суры (арабский + русский перевод) из локального JSON в public/data/
    const localSurahUrl = `${BASE_PATH}/data/surahs/${surahId}.json`;
    const localAllQuranUrl = `${BASE_PATH}/data/quran.json`;
    let lastAttemptedUrl = localSurahUrl;

    try {
      const localRes = await fetch(localSurahUrl);
      if (localRes.ok) {
        const localJson = (await localRes.json()) as LocalSurahJson;
        if (localJson?.number === surahId && Array.isArray(localJson.ayahs)) {
          const details = buildSurahDetailsFromLocal(localJson);
          setSurah(details);
          saveLastRead(details);
          setLoading(false);
          try {
            localStorage.setItem(lsCacheKey, JSON.stringify(details));
          } catch {
            /* ignore quota */
          }
          return;
        }
      }

      // Фолбэк на общий локальный файл public/data/quran.json (все 114 сур)
      lastAttemptedUrl = localAllQuranUrl;
      const allRes = await fetch(localAllQuranUrl);
      if (allRes.ok) {
        const allList = (await allRes.json()) as LocalSurahJson[];
        const found = Array.isArray(allList)
          ? allList.find((s) => s.number === surahId)
          : undefined;
        if (found && Array.isArray(found.ayahs)) {
          const details = buildSurahDetailsFromLocal(found);
          setSurah(details);
          saveLastRead(details);
          setLoading(false);
          try {
            localStorage.setItem(lsCacheKey, JSON.stringify(details));
          } catch {
            /* ignore quota */
          }
          return;
        }
      }
    } catch {
      /* Если локальные файлы недоступны — переходим к внешнему HTTPS API */
    }

    // 2. Внешний API строго по https:// без кастомных заголовков (чтобы не вызывать CORS preflight в Safari на iOS)
    const url = `https://api.alquran.cloud/v1/surah/${surahId}/editions/quran-uthmani,ru.kuliev,${reciter}`;
    lastAttemptedUrl = url;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);

    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.code !== 200 || !Array.isArray(json.data) || json.data.length < 3) {
        throw new Error("Некорректный ответ API");
      }

      const editions = json.data as Array<{
        number: number;
        name: string;
        englishName: string;
        englishNameTranslation: string;
        revelationType: string;
        numberOfAyahs: number;
        edition?: { identifier?: string };
        ayahs: Array<{
          number: number;
          numberInSurah: number;
          text: string;
          audio?: string;
          audioSecondary?: string[];
        }>;
      }>;

      const uthmani =
        editions.find((e) => e.edition?.identifier === "quran-uthmani") ?? editions[0];
      const kuliev =
        editions.find((e) => e.edition?.identifier === "ru.kuliev") ?? editions[1];

      const ruMap = new Map<number, string>();
      for (const a of kuliev.ayahs) {
        ruMap.set(a.numberInSurah, a.text);
      }

      const mergedAyahs: MergedAyah[] = uthmani.ayahs.map((a) => ({
        number: a.number,
        numberInSurah: a.numberInSurah,
        arabic: a.text,
        translation: ruMap.get(a.numberInSurah) ?? "",
        audio: getAyahAudioUrl(uthmani.number, a.numberInSurah),
      }));

      const details: SurahDetails = {
        number: uthmani.number,
        name: uthmani.name,
        englishName: uthmani.englishName,
        englishNameTranslation: uthmani.englishNameTranslation,
        revelationType: uthmani.revelationType,
        numberOfAyahs: uthmani.numberOfAyahs,
        ayahs: mergedAyahs,
      };

      setSurah(details);
      saveLastRead(details);
      try {
        localStorage.setItem(lsCacheKey, JSON.stringify(details));
      } catch {
        /* localStorage переполнен */
      }
    } catch (err) {
      const techMsg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      if (cachedDetails) {
        setSurah(cachedDetails);
        saveLastRead(cachedDetails);
        return;
      }
      // Резервный оффлайн-источник: пробуем достать суру из предкэшированных полных баз Корана
      try {
        if (typeof window !== "undefined" && "caches" in window) {
          const [arRes, ruRes] = await Promise.all([
            caches.match("https://api.alquran.cloud/v1/quran/quran-uthmani"),
            caches.match("https://api.alquran.cloud/v1/quran/ru.kuliev"),
          ]);
          if (arRes && ruRes) {
            const [arJson, ruJson] = await Promise.all([arRes.json(), ruRes.json()]);
            const arSurah = arJson?.data?.surahs?.find((s: { number: number }) => s.number === surahId);
            const ruSurah = ruJson?.data?.surahs?.find((s: { number: number }) => s.number === surahId);
            if (arSurah && ruSurah) {
              const ruMap = new Map<number, string>();
              for (const a of ruSurah.ayahs as Array<{ numberInSurah: number; text: string }>) {
                ruMap.set(a.numberInSurah, a.text);
              }
              const mergedAyahs: MergedAyah[] = (
                arSurah.ayahs as Array<{ number: number; numberInSurah: number; text: string }>
              ).map((a) => ({
                number: a.number,
                numberInSurah: a.numberInSurah,
                arabic: a.text,
                translation: ruMap.get(a.numberInSurah) ?? "",
                audio: getAyahAudioUrl(arSurah.number, a.numberInSurah),
              }));
              const details: SurahDetails = {
                number: arSurah.number,
                name: arSurah.name,
                englishName: arSurah.englishName,
                englishNameTranslation: arSurah.englishNameTranslation,
                revelationType: arSurah.revelationType,
                numberOfAyahs: arSurah.ayahs.length,
                ayahs: mergedAyahs,
              };
              setSurah(details);
              saveLastRead(details);
              return;
            }
          }
        }
      } catch {
        /* ignore offline fallback error */
      }
      setError("Не удалось загрузить суру. Проверьте подключение к интернету.");
      setErrorDetails(`${techMsg} · URL: ${lastAttemptedUrl}`);
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  }, [surahId, saveLastRead, stopAudio, settings.reciter]);

  useEffect(() => {
    loadSurah();
  }, [loadSurah]);

  const currentFontClass =
    FONT_SIZES.find((f) => f.key === settings.fontSize)?.className ?? FONT_SIZES[1].className;
  const ruName = surah ? getSurahRuName(surah.number, surah.englishName) : `Сура №${surahId}`;
  const ruMeaning = surah ? getSurahRuMeaning(surah.number, surah.englishNameTranslation) : "";

  return (
    <main
      className={`space-y-4 px-4 pt-4 ${activeAyah !== null ? "pb-36" : ""} ${isDark ? "text-slate-100" : "text-stone-900"
        }`}
    >
      {/* Единый глобальный управляемый HTMLAudioElement для стабильной работы звука в iOS Safari и PWA */}
      <audio
        id="surah-global-audio"
        ref={audioRef}
        preload="auto"
        playsInline
        className="hidden"
        onPlaying={handleAudioPlaying}
        onPause={handleAudioPause}
        onError={handleAudioError}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onDurationChange={handleLoadedMetadata}
      />

      {/* Краткое аккуратное уведомление об ошибке воспроизведения */}
      {audioToast && (
        <div
          role="alert"
          className={`fixed left-1/2 z-50 -translate-x-1/2 rounded-2xl border border-red-500/40 bg-slate-900/95 px-4 py-2.5 text-xs font-medium text-red-300 shadow-xl backdrop-blur-md ${activeAyah !== null ? "bottom-44" : "bottom-20"
            }`}
        >
          {audioToast}
        </div>
      )}

      {/* Верхняя панель управления */}
      <div className={`sticky top-[env(safe-area-inset-top)] z-30 -mx-4 border-b px-4 py-3 backdrop-blur-lg ${isDark ? "border-emerald-900/40 bg-slate-950/95" : "border-stone-200 bg-white/95 shadow-sm"
        }`}>
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/quran"
            prefetch={false}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition active:scale-95 ${isDark
                ? "border-white/10 bg-slate-900/90 text-slate-200 hover:border-emerald-500/40 hover:text-emerald-300"
                : "border-stone-300 bg-stone-100 text-stone-700 hover:border-emerald-500/40 hover:text-emerald-800"
              }`}
          >
            <ArrowLeft className="h-4 w-4 text-emerald-500" />
            Назад к списку
          </Link>

          {/* Переключатель размера арабского шрифта */}
          <div
            role="group"
            aria-label="Размер арабского шрифта"
            className={`inline-flex rounded-xl p-1 ${isDark ? "bg-slate-900" : "bg-stone-200"}`}
          >
            {FONT_SIZES.map((f) => {
              const active = settings.fontSize === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => updateSetting("fontSize", f.key)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${active
                      ? "bg-emerald-500 text-slate-950 shadow"
                      : isDark ? "text-slate-400 hover:text-slate-200" : "text-stone-600 hover:text-stone-900"
                    }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Кнопка «Слушать всю суру подряд» */}
        <button
          type="button"
          onClick={togglePlayAll}
          disabled={!surah || loading}
          className={`mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition active:scale-[0.99] disabled:opacity-40 ${playAll && (isPlaying || audioLoading)
              ? "bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/20"
              : isDark
                ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                : "border border-emerald-500/40 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
            }`}
        >
          {playAll && audioLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Загрузка аудио (аят {activeAyah ?? 1} из {surah?.numberOfAyahs})...
            </>
          ) : playAll && isPlaying ? (
            <>
              <Pause className="h-4 w-4 fill-current" />
              Остановить воспроизведение суры (аят {activeAyah ?? 1} из {surah?.numberOfAyahs})
            </>
          ) : (
            <>
              <ListMusic className="h-4 w-4" />
              Слушать всю суру подряд
            </>
          )}
        </button>

        {/* Панель настроек плеера: выбор чтеца, скорость и повтор */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {/* Переключатель чтеца */}
          <div
            role="group"
            aria-label="Выбор чтеца"
            className={`inline-flex flex-1 rounded-xl p-0.5 ${isDark ? "bg-slate-900" : "bg-stone-200"}`}
          >
            {RECITERS.map((r) => {
              const active = selectedReciter === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => handleReciterChange(r.id)}
                  className={`flex-1 truncate rounded-lg px-2 py-1 text-[11px] font-medium transition ${active
                      ? "bg-emerald-500 text-slate-950 shadow"
                      : isDark
                        ? "text-slate-400 hover:text-slate-200"
                        : "text-stone-600 hover:text-stone-900"
                    }`}
                >
                  {r.label}
                </button>
              );
            })}
          </div>

          {/* Кнопка скорости воспроизведения */}
          <button
            type="button"
            onClick={cyclePlaybackRate}
            aria-label={`Скорость воспроизведения: ${playbackRate}x`}
            className={`inline-flex items-center justify-center rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold tabular-nums transition active:scale-95 ${playbackRate !== 1
                ? "border-emerald-500 bg-emerald-500/20 text-emerald-400"
                : isDark
                  ? "border-white/10 bg-slate-900 text-slate-300 hover:border-emerald-500/40"
                  : "border-stone-300 bg-stone-100 text-stone-700 hover:border-emerald-500/40"
              }`}
          >
            {playbackRate}x
          </button>

          {/* Кнопка режима повтора */}
          <button
            type="button"
            onClick={cycleRepeatMode}
            aria-label="Режим повтора"
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-95 ${repeatMode !== "off"
                ? "border-emerald-500 bg-emerald-500/20 text-emerald-400"
                : isDark
                  ? "border-white/10 bg-slate-900 text-slate-300 hover:border-emerald-500/40"
                  : "border-stone-300 bg-stone-100 text-stone-700 hover:border-emerald-500/40"
              }`}
          >
            {repeatMode === "ayah" ? (
              <Repeat1 className="h-3.5 w-3.5" />
            ) : (
              <Repeat className="h-3.5 w-3.5" />
            )}
            <span>
              {repeatMode === "ayah" ? "Аят" : repeatMode === "surah" ? "Сура" : "Повтор"}
            </span>
          </button>
        </div>

        {/* Переключатель русских переводов Корана */}
        <div
          role="group"
          aria-label="Выбор перевода"
          className={`mt-2 flex items-center gap-1 overflow-x-auto rounded-xl p-0.5 ${isDark ? "bg-slate-900" : "bg-stone-200"
            }`}
        >
          {TRANSLATOR_OPTIONS.map((opt) => {
            const active = translator === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleTranslatorChange(opt.id)}
                className={`flex-1 shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium transition ${active
                    ? "bg-emerald-500 text-slate-950 shadow"
                    : isDark
                      ? "text-slate-400 hover:text-slate-200"
                      : "text-stone-600 hover:text-stone-900"
                  }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Скелетон загрузки */}
      {loading && (
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-3xl border border-white/5 bg-slate-900/80" />
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-3xl border border-white/5 bg-slate-900/80"
            />
          ))}
        </div>
      )}

      {/* Ошибка */}
      {error && !loading && (
        <div className="rounded-3xl border border-amber-500/30 bg-slate-900/80 p-6 text-center">
          <p className="text-sm text-amber-300">{error}</p>
          {errorDetails && (
            <p className="mt-2 break-all font-mono text-[11px] text-amber-200/75">
              {errorDetails}
            </p>
          )}
          <button
            type="button"
            onClick={loadSurah}
            className="mx-auto mt-4 flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <RefreshCw className="h-4 w-4" />
            Повторить загрузку
          </button>
        </div>
      )}

      {/* Содержимое суры */}
      {surah && !loading && (
        <>
          {/* Шапка суры */}
          <section className="overflow-hidden rounded-3xl border border-emerald-800/40 bg-gradient-to-br from-emerald-900/50 via-emerald-950/60 to-slate-900 p-5 text-center shadow-lg shadow-emerald-950/30">
            <span className="inline-block rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-0.5 text-xs font-medium text-emerald-300">
              Сура №{surah.number} · {formatRevelationType(surah.revelationType)} ·{" "}
              {formatAyahCount(surah.numberOfAyahs)}
            </span>
            <h1 className="mt-2 text-2xl font-bold text-white">{ruName}</h1>
            {ruMeaning && <p className="text-xs text-slate-300">«{ruMeaning}»</p>}
            <p dir="rtl" lang="ar" className="mt-2 font-arabic text-3xl text-emerald-300">
              {surah.name}
            </p>

            {/* Басмала перед сурами (кроме 1-й, где она внутри 1-го аята, и 9-й Ат-Тауба) */}
            {surah.number !== 1 && surah.number !== 9 && (
              <p
                dir="rtl"
                lang="ar"
                className="mt-4 border-t border-emerald-800/40 pt-4 font-arabic text-2xl text-emerald-200/90"
              >
                بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ
              </p>
            )}
          </section>

          {/* Список аятов */}
          <ul className="space-y-3.5">
            {surah.ayahs.map((ayah) => {
              const isCurrent = activeAyah === ayah.numberInSurah;
              const isCurrentPlaying = isCurrent && isPlaying;
              const isCurrentLoading = isCurrent && audioLoading;

              return (
                <li key={ayah.numberInSurah} id={`ayah-${ayah.numberInSurah}`}>
                  <article
                    className={`rounded-3xl border p-5 transition ${isCurrent
                        ? isDark
                          ? "border-emerald-500 bg-emerald-950/35 shadow-[0_0_25px_-8px] shadow-emerald-500/50"
                          : "border-emerald-500 bg-emerald-50/80 shadow-sm"
                        : isDark
                          ? "border-white/5 bg-slate-900/80 hover:border-emerald-500/30"
                          : "border-stone-200 bg-white hover:border-emerald-500/30 shadow-sm"
                      }`}
                  >
                    {/* Верхняя строка карточки: номер аята + кнопка Play/Pause */}
                    <div className="mb-4 flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold tabular-nums ${isCurrent
                            ? "bg-emerald-500 text-slate-950"
                            : isDark
                              ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                              : "border border-emerald-500/30 bg-emerald-50 text-emerald-700"
                          }`}
                      >
                        {surah.number}:{ayah.numberInSurah}
                        {isCurrentPlaying && <Volume2 className="h-3.5 w-3.5 animate-pulse" />}
                      </span>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setTutorAyah((prev) =>
                              prev === ayah.numberInSurah ? null : ayah.numberInSurah
                            )
                          }
                          aria-label={`Проверить чтение аята ${ayah.numberInSurah}`}
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition active:scale-95 ${
                            tutorAyah === ayah.numberInSurah
                              ? "border-emerald-500 bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20"
                              : isDark
                                ? "border-white/10 bg-slate-800/80 text-slate-200 hover:border-emerald-500/40 hover:text-emerald-300"
                                : "border-stone-200 bg-stone-50 text-stone-700 hover:border-emerald-500/40 hover:text-emerald-700"
                          }`}
                        >
                          <Mic className="h-3.5 w-3.5" />
                          Проверить
                        </button>

                        <button
                          type="button"
                          onClick={() => playAyah(ayah.numberInSurah)}
                          aria-label={
                            isCurrentPlaying
                              ? `Пауза аята ${ayah.numberInSurah}`
                              : isCurrentLoading
                                ? `Загрузка аята ${ayah.numberInSurah}`
                                : `Слушать аят ${ayah.numberInSurah}`
                          }
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition active:scale-95 ${isCurrentPlaying
                              ? "bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/25"
                              : isDark
                                ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                                : "border border-emerald-500/30 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            }`}
                        >
                          {isCurrentLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : isCurrentPlaying ? (
                            <Pause className="h-4 w-4 fill-current" />
                          ) : (
                            <Play className="h-4 w-4 fill-current" />
                          )}
                          {isCurrentPlaying ? "Пауза" : "Слушать"}
                        </button>
                      </div>
                    </div>

                    {/* Арабский текст аята справа налево шрифтом Amiri */}
                    <p
                      dir="rtl"
                      lang="ar"
                      className={`font-arabic text-right transition-all ${currentFontClass} ${isDark ? "text-white" : "text-stone-900"}`}
                    >
                      {ayah.arabic}
                    </p>

                    {/* Русский перевод */}
                    {translator !== "arabic" && (() => {
                      const idx = ayah.numberInSurah - 1;
                      const kulievText = ayah.translation;
                      const abuadelText = extraTranslations?.abuadel?.[idx] ?? "";
                      const osmanovText = extraTranslations?.osmanov?.[idx] ?? "";

                      if (translator === "all") {
                        const items = [
                          { author: "Эльмир Кулиев", text: kulievText },
                          { author: "Абу Адель", text: abuadelText },
                          { author: "М.-Н. Османов", text: osmanovText },
                        ].filter((item) => Boolean(item.text));
                        if (!items.length) return null;
                        return (
                          <ScrollRevealTranslation>
                            <div
                              className={`mt-4 space-y-3 border-t pt-3.5 ${isDark ? "border-white/5" : "border-stone-200"
                                }`}
                            >
                              {items.map((item) => (
                                <div key={item.author}>
                                  <span className="mb-0.5 block text-[11px] font-semibold uppercase tracking-wider text-emerald-500">
                                    {item.author}
                                  </span>
                                  <p
                                    className={`text-[15px] leading-relaxed ${isDark ? "text-slate-300" : "text-stone-700"
                                      }`}
                                  >
                                    {item.text}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </ScrollRevealTranslation>
                        );
                      }

                      const selectedText =
                        translator === "abuadel"
                          ? abuadelText || kulievText
                          : translator === "osmanov"
                            ? osmanovText || kulievText
                            : kulievText;

                      if (!selectedText) return null;
                      return (
                        <ScrollRevealTranslation>
                          <p
                            className={`mt-4 border-t pt-3.5 text-[15px] leading-relaxed ${isDark
                                ? "border-white/5 text-slate-300"
                                : "border-stone-200 text-stone-700"
                              }`}
                          >
                            {selectedText}
                          </p>
                        </ScrollRevealTranslation>
                      );
                    })()}

                    {/* Тренажёр таджвида прямо под выбранным аятом */}
                    {tutorAyah === ayah.numberInSurah && (
                      <TajweedLiveTutor
                        surahNumber={surah.number}
                        ayahNumber={ayah.numberInSurah}
                        arabicText={ayah.arabic}
                        isDark={isDark}
                        onClose={() => setTutorAyah(null)}
                      />
                    )}
                  </article>
                </li>
              );
            })}
          </ul>

          {/* Навигация между соседними сурами */}
          <div className="flex items-center justify-between gap-3 pb-4 pt-2">
            {surah.number > 1 ? (
              <Link
                href={`/quran/${surah.number - 1}`}
                prefetch={false}
                className="flex flex-1 items-center gap-2 rounded-2xl border border-white/10 bg-slate-900/80 px-4 py-3 text-xs font-medium text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-300"
              >
                <ChevronLeft className="h-4 w-4 shrink-0 text-emerald-400" />
                <span className="truncate">
                  {surah.number - 1}. {getSurahRuName(surah.number - 1)}
                </span>
              </Link>
            ) : (
              <div className="flex-1" />
            )}

            {surah.number < 114 ? (
              <Link
                href={`/quran/${surah.number + 1}`}
                prefetch={false}
                className="flex flex-1 items-center justify-end gap-2 rounded-2xl border border-white/10 bg-slate-900/80 px-4 py-3 text-right text-xs font-medium text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-300"
              >
                <span className="truncate">
                  {surah.number + 1}. {getSurahRuName(surah.number + 1)}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-emerald-400" />
              </Link>
            ) : (
              <div className="flex-1" />
            )}
          </div>
        </>
      )}

      {/* Нижняя компактная панель плеера со шкалой прогресса и управлением */}
      {surah && activeAyah !== null && (
        <div
          className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-lg -translate-x-1/2 rounded-2xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-xl transition-all ${isDark
              ? "border-emerald-500/30 bg-slate-950/95 text-slate-100"
              : "border-stone-200 bg-white/95 text-stone-900 shadow-stone-900/10"
            }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => playAyah(activeAyah)}
                aria-label={isPlaying ? "Пауза" : "Слушать"}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/25 transition active:scale-95"
              >
                {audioLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" />
                ) : (
                  <Play className="h-4 w-4 fill-current" />
                )}
              </button>

              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">
                  Аят {activeAyah} из {surah.numberOfAyahs}
                </p>
                <p className={`truncate text-[10px] ${isDark ? "text-slate-400" : "text-stone-500"}`}>
                  {RECITERS.find((r) => r.id === selectedReciter)?.label}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={cyclePlaybackRate}
                className={`rounded-lg border px-2 py-1 text-[11px] font-semibold tabular-nums transition active:scale-95 ${playbackRate !== 1
                    ? "border-emerald-500 bg-emerald-500/20 text-emerald-400"
                    : isDark
                      ? "border-white/10 bg-slate-900 text-slate-300"
                      : "border-stone-200 bg-stone-100 text-stone-700"
                  }`}
              >
                {playbackRate}x
              </button>

              <button
                type="button"
                onClick={cycleRepeatMode}
                aria-label="Режим повтора"
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition active:scale-95 ${repeatMode !== "off"
                    ? "border-emerald-500 bg-emerald-500/20 text-emerald-400"
                    : isDark
                      ? "border-white/10 bg-slate-900 text-slate-300"
                      : "border-stone-200 bg-stone-100 text-stone-700"
                  }`}
              >
                {repeatMode === "ayah" ? (
                  <Repeat1 className="h-3.5 w-3.5" />
                ) : (
                  <Repeat className="h-3.5 w-3.5" />
                )}
                <span>
                  {repeatMode === "ayah" ? "Аят" : repeatMode === "surah" ? "Сура" : "Выкл"}
                </span>
              </button>
            </div>
          </div>

          {/* Ползунок прогресса с перемоткой и временем */}
          <div className="mt-2 flex items-center gap-2">
            <span className={`w-9 text-[10px] tabular-nums ${isDark ? "text-slate-400" : "text-stone-500"}`}>
              {formatAudioTime(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 100}
              step={0.1}
              value={duration > 0 ? Math.min(currentTime, duration) : 0}
              onChange={(e) => handleSeek(Number(e.target.value))}
              disabled={duration <= 0}
              aria-label="Прогресс воспроизведения"
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-emerald-500/25 accent-emerald-500 disabled:cursor-default disabled:opacity-50"
            />
            <span className={`w-9 text-right text-[10px] tabular-nums ${isDark ? "text-slate-400" : "text-stone-500"}`}>
              {formatAudioTime(duration)}
            </span>
          </div>
        </div>
      )}
    </main>
  );
}
