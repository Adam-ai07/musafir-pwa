"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Mic,
  MicOff,
  RotateCcw,
  Square,
  Volume2,
  X,
} from "lucide-react";

export type TajweedRuleKey = "ghunnah" | "qalqalah" | "madd" | "nun_tanwin" | "makhraj";

export interface TajweedRuleInfo {
  key: TajweedRuleKey;
  title: string;
  shortLabel: string;
  explanation: string;
  colorClassDark: string;
  colorClassLight: string;
}

export const TAJWEED_RULES: Record<TajweedRuleKey, TajweedRuleInfo> = {
  ghunnah: {
    key: "ghunnah",
    title: "Гунна (الغنة)",
    shortLabel: "Гунна",
    explanation: "Удвоенные буквы نّ / مّ — тянуть звук в нос на 2 огласовки.",
    colorClassDark: "text-amber-300",
    colorClassLight: "text-amber-700",
  },
  qalqalah: {
    key: "qalqalah",
    title: "Калькаля (القلقلة)",
    shortLabel: "Калькаля",
    explanation: "Буква ق ط ب ج د с сукуном — произносить чётко с лёгким отскоком.",
    colorClassDark: "text-sky-300",
    colorClassLight: "text-sky-700",
  },
  madd: {
    key: "madd",
    title: "Мадд (المد)",
    shortLabel: "Мадд",
    explanation: "Знак удлинения (ـَا / ـُو / ـِي / آ) — плавно тянуть гласную.",
    colorClassDark: "text-purple-300",
    colorClassLight: "text-purple-700",
  },
  nun_tanwin: {
    key: "nun_tanwin",
    title: "Ихфа / Изхар / Идгам",
    shortLabel: "Нун / Танвин",
    explanation:
      "Буква نْ с сукуном или танвин — произносится скрыто (Ихфа), слитно (Идгам) или ясно (Изхар).",
    colorClassDark: "text-teal-300",
    colorClassLight: "text-teal-700",
  },
  makhraj: {
    key: "makhraj",
    title: "Махрадж (المخرج)",
    shortLabel: "Махрадж",
    explanation: "Неверная буква или огласовка — проверьте артикуляцию (махрадж) и харакаты.",
    colorClassDark: "text-rose-300",
    colorClassLight: "text-rose-700",
  },
};

/**
 * Определение правила таджвида по буквам и огласовкам проблемного арабского слова.
 */
export function detectTajweedRule(arabicWord: string): TajweedRuleInfo {
  const clean = arabicWord.replace(/\uFEFF/g, "");

  // 1. Удвоенные نّ / مّ — Гунна (учитываем любой порядок огласовок и шадды)
  if (/[نم][\u064B-\u0650\u0670]*\u0651/.test(clean)) {
    return TAJWEED_RULES.ghunnah;
  }

  // 2. Буквы ق ط ب ج د с сукуном (обычный сукун \u0652 или коранический \u06E1) — Калькаля
  if (/[قطبجد][\u0652\u06E1]/.test(clean)) {
    return TAJWEED_RULES.qalqalah;
  }

  // 3. Знаки удлинения ـَا / ـُو / ـِي / آ / мадда — Мадд
  if (/\u064E\u0627|\u064F\u0648|\u0650\u064A|\u0622|\u0653|\u0670/.test(clean)) {
    return TAJWEED_RULES.madd;
  }

  // 4. نْ или танвин — Ихфа / Изхар / Идгам
  if (/\u0646[\u0652\u06E1]|[\u064B\u064C\u064D\u08F0\u08F1\u08F2]/.test(clean)) {
    return TAJWEED_RULES.nun_tanwin;
  }

  // 5. Остальные случаи — Махрадж
  return TAJWEED_RULES.makhraj;
}

/** Прямая ссылка на голос Аймана Сувейда (EveryAyah CDN) */
export function getSowaidAyahUrl(surahNumber: number, ayahNumber: number): string {
  const surahPad = String(surahNumber).padStart(3, "0");
  const ayahPad = String(ayahNumber).padStart(3, "0");
  return `https://everyayah.com/data/Ayman_Sowaid_64kbps/${surahPad}${ayahPad}.mp3`;
}

/** Проверка, является ли токен чисто кораническим знаком паузы (вакф) без букв */
function isWaqfSignOnly(token: string): boolean {
  const stripped = token.replace(/[\uFEFF\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\s]/g, "");
  return stripped.length === 0;
}

/** Нормализация арабского слова для сравнения с потоковым распознаванием речи */
function normalizeArabic(text: string, expandDaggerAlif = false): string {
  let s = text.replace(/\uFEFF/g, "");
  if (expandDaggerAlif) {
    s = s.replace(/\u0670/g, "ا");
  }
  s = s
    // Удаляем огласовки, знаки таджвида и коранические пометки
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08F0-\u08F3]/g, "")
    // Удаляем кашиду (tatweel)
    .replace(/\u0640/g, "")
    // Унифицируем алифы
    .replace(/[أإآٱ]/g, "ا")
    // Унифицируем алиф-максура и йа
    .replace(/ى/g, "ي")
    // Унифицируем та марбута и ха
    .replace(/ة/g, "ه")
    // Унифицируем хамзу на подставках
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    // Удаляем пунктуацию
    .replace(/[^\u0621-\u064A\s]/g, "")
    .trim();
  return s;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = Math.min(prev, dp[j], dp[j - 1]) + 1;
      }
      prev = temp;
    }
  }
  return dp[b.length];
}

function wordsMatch(spokenRaw: string, expectedRaw: string): boolean {
  const spoken = normalizeArabic(spokenRaw, false);
  if (!spoken) return false;
  const exp1 = normalizeArabic(expectedRaw, false);
  const exp2 = normalizeArabic(expectedRaw, true);

  if (spoken === exp1 || spoken === exp2) return true;

  // Убираем начальный артикль/хамзу для мягкого фонетического сравнения у длинных слов
  const spokenNoHamza = spoken.replace(/ء/g, "");
  const exp1NoHamza = exp1.replace(/ء/g, "");
  const exp2NoHamza = exp2.replace(/ء/g, "");
  if (spokenNoHamza === exp1NoHamza || spokenNoHamza === exp2NoHamza) return true;

  if (exp1.length >= 4 && levenshtein(spokenNoHamza, exp1NoHamza) <= 1) return true;
  if (exp2.length >= 4 && levenshtein(spokenNoHamza, exp2NoHamza) <= 1) return true;

  return false;
}

function isInterimPrefixMatch(spokenRaw: string, expectedRaw: string): boolean {
  const spoken = normalizeArabic(spokenRaw, false).replace(/ء/g, "");
  if (!spoken) return true;
  const exp1 = normalizeArabic(expectedRaw, false).replace(/ء/g, "");
  const exp2 = normalizeArabic(expectedRaw, true).replace(/ء/g, "");
  return exp1.startsWith(spoken) || exp2.startsWith(spoken);
}

/** Воспроизведение короткого мягкого звукового сигнала ошибки через Web Audio API */
function playSoftErrorBeep() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(420, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(300, ctx.currentTime + 0.16);

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.14, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.21);
    osc.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    /* ignore AudioContext restrictions */
  }
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export interface TajweedLiveTutorProps {
  surahNumber: number;
  ayahNumber: number;
  arabicText: string;
  isDark?: boolean;
  highlightTajweed?: boolean;
  onClose?: () => void;
}

type TutorPhase = "idle" | "listening" | "error" | "completed";

export default function TajweedLiveTutor({
  surahNumber,
  ayahNumber,
  arabicText,
  isDark = true,
  highlightTajweed = true,
  onClose,
}: TajweedLiveTutorProps) {
  const words = useMemo(
    () =>
      arabicText
        .replace(/\uFEFF/g, "")
        .trim()
        .split(/\s+/)
        .filter(Boolean),
    [arabicText]
  );

  // Индексы реальных читаемых слов (пропускаем знаки вакфа ۚ ۖ ۗ и т.п.)
  const speakableIndices = useMemo(() => {
    const indices: number[] = [];
    words.forEach((w, idx) => {
      if (!isWaqfSignOnly(w)) indices.push(idx);
    });
    return indices;
  }, [words]);

  const [speechSupported, setSpeechSupported] = useState<boolean>(true);
  const [phase, setPhase] = useState<TutorPhase>("idle");
  const [matchedSpeakableCount, setMatchedSpeakableCount] = useState(0);
  const [errorWordIndex, setErrorWordIndex] = useState<number | null>(null);
  const [errorRule, setErrorRule] = useState<TajweedRuleInfo | null>(null);
  const [spokenDebug, setSpokenDebug] = useState<string>("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [playingSample, setPlayingSample] = useState(false);

  // Состояния резервного MediaRecorder (если SpeechRecognition не поддерживается)
  const [isRecordingFallback, setIsRecordingFallback] = useState(false);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const tutorAudioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const phaseRef = useRef<TutorPhase>(phase);
  phaseRef.current = phase;
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Проверяем наличие SpeechRecognition в браузере
  useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    setSpeechSupported(Boolean(ctor));
  }, []);

  const stopSampleAndSpeech = useCallback(() => {
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
    }
    if (tutorAudioRef.current) {
      tutorAudioRef.current.pause();
      try {
        tutorAudioRef.current.currentTime = 0;
      } catch {
        /* ignore */
      }
    }
    setPlayingSample(false);
  }, []);

  const stopRecognition = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        /* ignore */
      }
      recognitionRef.current = null;
    }
  }, []);

  const cleanupFallbackRecorder = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        /* ignore */
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setIsRecordingFallback(false);
  }, []);

  // Сброс состояния при смене аята или размонтировании
  useEffect(() => {
    stopRecognition();
    stopSampleAndSpeech();
    cleanupFallbackRecorder();
    setPhase("idle");
    phaseRef.current = "idle";
    setMatchedSpeakableCount(0);
    setErrorWordIndex(null);
    setErrorRule(null);
    setSpokenDebug("");
    setStatusMessage(null);
    setRecordedAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });

    return () => {
      stopRecognition();
      stopSampleAndSpeech();
      cleanupFallbackRecorder();
    };
  }, [surahNumber, ayahNumber, stopRecognition, stopSampleAndSpeech, cleanupFallbackRecorder]);

  // Запуск чтения аята голосом Аймана Сувейда
  const playAymanSowaidSample = useCallback(() => {
    const audio = tutorAudioRef.current;
    if (!audio) return;
    const url = getSowaidAyahUrl(surahNumber, ayahNumber);
    audio.pause();
    try {
      audio.currentTime = 0;
    } catch {
      /* ignore */
    }
    audio.src = url;
    audio.load();
    setPlayingSample(true);
    audio.play().catch(() => {
      setPlayingSample(false);
    });
  }, [ayahNumber, surahNumber]);

  // Реакция на ошибку в ту же секунду: стоп распознавание, подсветка красным, звук, вибрация, разбор, озвучка + Айман Сувейд
  const triggerWordError = useCallback(
    (wordIdx: number, heardWord?: string) => {
      if (phaseRef.current === "error") return;
      phaseRef.current = "error";
      setPhase("error");

      // 1. Немедленно остановить распознавание
      stopRecognition();

      // 2. Подсветить слово красным + определить правило
      const problemWord = words[wordIdx] ?? "";
      const rule = detectTajweedRule(problemWord);
      setErrorWordIndex(wordIdx);
      setErrorRule(rule);
      if (heardWord) {
        setStatusMessage(`Услышано: «${heardWord}»`);
      }

      // 3. Короткий мягкий звуковой сигнал и вибрация 250 мс
      playSoftErrorBeep();
      if (typeof navigator !== "undefined") {
        navigator.vibrate?.(250);
      }

      // 4. Озвучить объяснение через speechSynthesis (ru-RU), затем включить правильное чтение Аймана Сувейда
      const launchSampleOnce = () => {
        if (fallbackTimerRef.current) {
          clearTimeout(fallbackTimerRef.current);
          fallbackTimerRef.current = null;
        }
        if (phaseRef.current === "error") {
          playAymanSowaidSample();
        }
      };

      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(
            `Ошибка. ${rule.title}. ${rule.explanation}`
          );
          utterance.lang = "ru-RU";
          utterance.rate = 1.0;
          utterance.onend = launchSampleOnce;
          utterance.onerror = launchSampleOnce;
          // Защитный таймер на случай, если браузер не вызовет onend
          fallbackTimerRef.current = setTimeout(launchSampleOnce, 6500);
          window.speechSynthesis.speak(utterance);
          return;
        } catch {
          /* fallback below */
        }
      }

      launchSampleOnce();
    },
    [playAymanSowaidSample, stopRecognition, words]
  );

  // Старт потокового распознавания речи
  const startListening = useCallback(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      setSpeechSupported(false);
      return;
    }

    stopRecognition();
    stopSampleAndSpeech();

    // Мягко подготавливаем аудиоэлемент внутри пользовательского клика для iOS Safari
    if (tutorAudioRef.current) {
      tutorAudioRef.current.src = getSowaidAyahUrl(surahNumber, ayahNumber);
      tutorAudioRef.current.load();
    }

    setMatchedSpeakableCount(0);
    setErrorWordIndex(null);
    setErrorRule(null);
    setSpokenDebug("");
    setStatusMessage(null);
    setPhase("listening");
    phaseRef.current = "listening";

    try {
      const recognition = new SpeechRecCtor();
      recognition.lang = "ar-SA";
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        if (phaseRef.current !== "listening") return;

        // Собираем полный распознанный поток с начала текущей попытки
        let fullTranscript = "";
        let lastResultIsFinal = true;
        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          const alt = result[0];
          if (alt?.transcript) {
            fullTranscript += " " + alt.transcript;
          }
          if (i === event.results.length - 1) {
            lastResultIsFinal = Boolean(result.isFinal);
          }
        }

        const trimmed = fullTranscript.trim();
        setSpokenDebug(trimmed);
        if (!trimmed) return;

        const spokenTokens = trimmed.split(/\s+/).filter(Boolean);
        let sIdx = 0;
        let eIdx = 0;

        while (sIdx < spokenTokens.length && eIdx < speakableIndices.length) {
          const expectedWordIdx = speakableIndices[eIdx];
          const expectedWord = words[expectedWordIdx];
          const spokenWord = spokenTokens[sIdx];

          if (wordsMatch(spokenWord, expectedWord)) {
            sIdx++;
            eIdx++;
          } else {
            const isLastToken = sIdx === spokenTokens.length - 1;
            // Если это промежуточный результат и начало слова совпадает — даём договорить слово
            if (
              !lastResultIsFinal &&
              isLastToken &&
              isInterimPrefixMatch(spokenWord, expectedWord)
            ) {
              break;
            }

            // Проверяем, не пропущено ли текущее слово (следующее слово совпало со сказанным)
            const nextExpectedIdx =
              eIdx + 1 < speakableIndices.length ? speakableIndices[eIdx + 1] : null;
            if (nextExpectedIdx !== null && wordsMatch(spokenWord, words[nextExpectedIdx])) {
              setMatchedSpeakableCount(eIdx);
              triggerWordError(expectedWordIdx, `${spokenWord} (пропущено слово)`);
              return;
            }

            // Текущее слово не совпало с ожидаемым
            setMatchedSpeakableCount(eIdx);
            triggerWordError(expectedWordIdx, spokenWord);
            return;
          }
        }

        setMatchedSpeakableCount(eIdx);

        if (eIdx >= speakableIndices.length) {
          phaseRef.current = "completed";
          setPhase("completed");
          stopRecognition();
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (phaseRef.current !== "listening") return;
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          setStatusMessage("Доступ к микрофону запрещён в настройках браузера.");
          setPhase("idle");
          phaseRef.current = "idle";
        } else if (event.error === "language-not-supported") {
          setSpeechSupported(false);
          setPhase("idle");
          phaseRef.current = "idle";
        } else if (event.error !== "aborted" && event.error !== "no-speech") {
          setStatusMessage(`Ошибка распознавания: ${event.error}`);
          setPhase("idle");
          phaseRef.current = "idle";
        }
      };

      recognition.onend = () => {
        // Если ещё в режиме прослушивания и аят не дочитан (таймаут тишины браузера) — аккуратно завершаем
        if (phaseRef.current === "listening") {
          setPhase("idle");
          phaseRef.current = "idle";
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setSpeechSupported(false);
      setPhase("idle");
      phaseRef.current = "idle";
    }
  }, [
    ayahNumber,
    speakableIndices,
    stopRecognition,
    stopSampleAndSpeech,
    surahNumber,
    triggerWordError,
    words,
  ]);

  const stopListeningManually = useCallback(() => {
    stopRecognition();
    stopSampleAndSpeech();
    setPhase("idle");
    phaseRef.current = "idle";
  }, [stopRecognition, stopSampleAndSpeech]);

  // Запись голоса через MediaRecorder (резерв при отсутствии SpeechRecognition)
  const toggleFallbackRecording = useCallback(async () => {
    if (isRecordingFallback) {
      cleanupFallbackRecorder();
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setStatusMessage("Запись с микрофона недоступна в этом браузере.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const url = URL.createObjectURL(blob);
        setRecordedAudioUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setIsRecordingFallback(false);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingFallback(true);
      setStatusMessage(null);
    } catch {
      setStatusMessage("Не удалось получить доступ к микрофону.");
    }
  }, [cleanupFallbackRecorder, isRecordingFallback]);

  // Подсчитываем позицию слова среди читаемых слов
  const speakableOrderMap = useMemo(() => {
    const map = new Map<number, number>();
    speakableIndices.forEach((wordIdx, order) => map.set(wordIdx, order));
    return map;
  }, [speakableIndices]);

  return (
    <div
      className={`mt-4 rounded-2xl border p-4 transition-all ${
        isDark
          ? "border-emerald-500/30 bg-slate-950/80 text-slate-100"
          : "border-emerald-500/30 bg-emerald-50/50 text-stone-900"
      }`}
    >
      {/* Скрытый аудиоэлемент для чтения образца Айманом Сувейдом */}
      <audio
        ref={tutorAudioRef}
        preload="auto"
        playsInline
        className="hidden"
        onPlaying={() => setPlayingSample(true)}
        onPause={() => setPlayingSample(false)}
        onEnded={() => setPlayingSample(false)}
        onError={() => setPlayingSample(false)}
      />

      {/* Шапка тренажёра */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500">
            <Mic className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-semibold">
              Тренажёр таджвида · {surahNumber}:{ayahNumber}
            </p>
            <p className={`text-[11px] ${isDark ? "text-slate-400" : "text-stone-500"}`}>
              {phase === "listening"
                ? "Слушаю чтение вслух..."
                : phase === "error"
                  ? "Найдена ошибка — разбор таджвида"
                  : phase === "completed"
                    ? "Аят прочитан верно!"
                    : "Нажмите «Начать чтение» и прочитайте аят вслух"}
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={() => {
              stopListeningManually();
              onClose();
            }}
            aria-label="Закрыть тренажёр"
            className={`rounded-lg p-1.5 transition ${
              isDark
                ? "text-slate-400 hover:bg-slate-800 hover:text-white"
                : "text-stone-500 hover:bg-stone-200 hover:text-stone-900"
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Интерактивный арабский текст по словам */}
      <div
        dir="rtl"
        lang="ar"
        className={`flex flex-wrap gap-x-2 gap-y-2 rounded-xl border p-3.5 font-arabic text-2xl leading-[2.2] ${
          isDark ? "border-white/10 bg-slate-900/90" : "border-stone-200 bg-white"
        }`}
      >
        {words.map((word, idx) => {
          const order = speakableOrderMap.get(idx);
          const isMatched = order !== undefined && order < matchedSpeakableCount;
          const isError = errorWordIndex === idx;
          const isCurrent =
            phase === "listening" && order !== undefined && order === matchedSpeakableCount;
          const rule = highlightTajweed ? detectTajweedRule(word) : null;

          let wordStyle = "";
          if (isError) {
            wordStyle = isDark
              ? "border-red-500 bg-red-500/25 text-red-300 shadow-[0_0_12px_rgba(239,68,68,0.35)]"
              : "border-red-500 bg-red-100 text-red-700";
          } else if (isMatched) {
            wordStyle = isDark
              ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-300"
              : "border-emerald-500 bg-emerald-100 text-emerald-800";
          } else if (isCurrent) {
            wordStyle = isDark
              ? "border-emerald-400/50 bg-emerald-500/10 text-white underline decoration-emerald-400/60 underline-offset-8"
              : "border-emerald-500/50 bg-emerald-50 text-stone-900 underline decoration-emerald-500/60 underline-offset-8";
          } else if (rule && rule.key !== "makhraj" && rule.key !== "nun_tanwin") {
            wordStyle = `border-transparent ${
              isDark ? rule.colorClassDark : rule.colorClassLight
            }`;
          } else {
            wordStyle = `border-transparent ${isDark ? "text-slate-100" : "text-stone-900"}`;
          }

          return (
            <span
              key={`${idx}-${word}`}
              className={`inline-block rounded-lg border px-1.5 py-0.5 transition-all ${wordStyle}`}
            >
              {word}
            </span>
          );
        })}
      </div>

      {/* Цветовая легенда правил таджвида */}
      {highlightTajweed && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px]">
          <span className={isDark ? "text-amber-300" : "text-amber-700"}>● Гунна (نّ / مّ)</span>
          <span className={isDark ? "text-sky-300" : "text-sky-700"}>● Калькаля (قطبجد)</span>
          <span className={isDark ? "text-purple-300" : "text-purple-700"}>● Мадд (тянуть)</span>
          <span className="text-emerald-500">● Верно</span>
          <span className="text-red-500">● Ошибка</span>
        </div>
      )}

      {/* Кнопки управления распознаванием или резервный MediaRecorder */}
      {speechSupported ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {phase === "listening" ? (
            <button
              type="button"
              onClick={stopListeningManually}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-500 px-3.5 py-2 text-xs font-semibold text-white shadow-md transition active:scale-95"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Остановить
            </button>
          ) : (
            <button
              type="button"
              onClick={startListening}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-md shadow-emerald-500/20 transition hover:bg-emerald-400 active:scale-95"
            >
              {phase === "error" || phase === "completed" ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Повторить попытку
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" />
                  Начать чтение
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={playAymanSowaidSample}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition active:scale-95 ${
              playingSample
                ? "border-emerald-500 bg-emerald-500/20 text-emerald-400"
                : isDark
                  ? "border-white/10 bg-slate-900 text-slate-200 hover:border-emerald-500/40"
                  : "border-stone-300 bg-white text-stone-700 hover:border-emerald-500/40"
            }`}
          >
            <Volume2 className={`h-3.5 w-3.5 ${playingSample ? "animate-pulse" : ""}`} />
            {playingSample ? "Читает Айман Сувейд..." : "Эталон (Айман Сувейд)"}
          </button>
        </div>
      ) : (
        <div
          className={`mt-3 rounded-xl border p-3 ${
            isDark ? "border-amber-500/30 bg-amber-950/20" : "border-amber-300 bg-amber-50"
          }`}
        >
          <p className={`text-xs font-medium ${isDark ? "text-amber-300" : "text-amber-800"}`}>
            Потоковое распознавание арабской речи не поддерживается в этом браузере. Запишите свой
            голос и сравните его с чтением Аймана Сувейда:
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleFallbackRecording}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition active:scale-95 ${
                isRecordingFallback
                  ? "bg-red-500 text-white"
                  : "bg-emerald-500 text-slate-950"
              }`}
            >
              {isRecordingFallback ? (
                <>
                  <MicOff className="h-3.5 w-3.5" />
                  Остановить запись
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" />
                  Записать голос
                </>
              )}
            </button>

            <button
              type="button"
              onClick={playAymanSowaidSample}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${
                isDark
                  ? "border-white/10 bg-slate-900 text-slate-200"
                  : "border-stone-300 bg-white text-stone-700"
              }`}
            >
              <Volume2 className="h-3.5 w-3.5 text-emerald-500" />
              {playingSample ? "Читает Айман Сувейд..." : "Слушать чтеца"}
            </button>
          </div>

          {recordedAudioUrl && (
            <div className="mt-2.5">
              <p className={`mb-1 text-[11px] ${isDark ? "text-slate-400" : "text-stone-600"}`}>
                Ваша запись:
              </p>
              <audio controls src={recordedAudioUrl} className="h-9 w-full" />
            </div>
          )}
        </div>
      )}

      {/* Распознанный поток в реальном времени */}
      {phase === "listening" && spokenDebug && (
        <p
          dir="rtl"
          lang="ar"
          className={`mt-2 truncate rounded-lg px-2.5 py-1 text-right font-arabic text-sm ${
            isDark ? "bg-slate-900/70 text-slate-400" : "bg-white/80 text-stone-500"
          }`}
        >
          {spokenDebug}
        </p>
      )}

      {statusMessage && phase !== "error" && (
        <p className={`mt-2 text-xs ${isDark ? "text-amber-300" : "text-amber-700"}`}>
          {statusMessage}
        </p>
      )}

      {/* Карточка мгновенного разбора ошибки таджвида */}
      {phase === "error" && errorRule && errorWordIndex !== null && (
        <div
          className={`mt-3 rounded-xl border p-3.5 ${
            isDark
              ? "border-red-500/40 bg-red-950/30 text-slate-100"
              : "border-red-300 bg-red-50 text-stone-900"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
              <span className="text-xs font-bold text-red-400">{errorRule.title}</span>
            </div>
            <span dir="rtl" lang="ar" className="font-arabic text-lg text-red-300">
              {words[errorWordIndex]}
            </span>
          </div>

          <p className={`mt-1.5 text-xs leading-relaxed ${isDark ? "text-slate-200" : "text-stone-700"}`}>
            {errorRule.explanation}
          </p>

          {statusMessage && (
            <p className={`mt-1 text-[11px] ${isDark ? "text-slate-400" : "text-stone-500"}`}>
              {statusMessage}
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={startListening}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 active:scale-95"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Повторить попытку
            </button>
            <button
              type="button"
              onClick={playAymanSowaidSample}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition active:scale-95 ${
                isDark
                  ? "border-white/15 bg-slate-900 text-slate-200 hover:border-emerald-500/40"
                  : "border-stone-300 bg-white text-stone-700 hover:border-emerald-500/40"
              }`}
            >
              <Volume2 className="h-3.5 w-3.5 text-emerald-500" />
              {playingSample ? "Играет Айман Сувейд..." : "Прослушать образец"}
            </button>
          </div>
        </div>
      )}

      {/* Карточка успешного завершения */}
      {phase === "completed" && (
        <div
          className={`mt-3 flex items-center justify-between gap-2 rounded-xl border p-3 ${
            isDark
              ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-300"
              : "border-emerald-400 bg-emerald-50 text-emerald-800"
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
            Ма ша Аллах! Все слова аята прочитаны верно.
          </div>
          <button
            type="button"
            onClick={startListening}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-slate-950"
          >
            <RotateCcw className="h-3 w-3" />
            Ещё раз
          </button>
        </div>
      )}
    </div>
  );
}
