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

/** Порог сходства слов (по Левенштейну после нормализации), начиная с которого слово считается прочитанным верно */
const SIMILARITY_THRESHOLD = 0.85;

/**
 * Нормализация арабского текста к единому стандарту (Усмани ↔ стандартная орфография распознавателя):
 * удаляем огласовки, танвины, шадду, сукун, знаки остановки (ۖ ۗ ۘ ۙ ۚ ۛ ۜ) и татвиль;
 * ٱ أ إ آ и маленький алиф ٰ → ا; ى → ي; ة → ه.
 */
function normalizeArabic(text: string, daggerAlifAsAlif = true): string {
  return text
    .replace(/\uFEFF/g, "")
    // Маленький (кинжальный) алиф ٰ → обычный алиф (или удаляем во втором варианте сравнения)
    .replace(/\u0670/g, daggerAlifAsAlif ? "\u0627" : "")
    // Огласовки, танвины, шадда, сукун, мадда, коранические знаки остановки и пометки
    .replace(/[\u0610-\u061A\u064B-\u065F\u06D6-\u06ED\u08D3-\u08FF]/g, "")
    // Татвиль (кашида)
    .replace(/\u0640/g, "")
    // ٱ أ إ آ → ا
    .replace(/[\u0671\u0623\u0625\u0622]/g, "\u0627")
    // ى → ي
    .replace(/\u0649/g, "\u064A")
    // ة → ه
    .replace(/\u0629/g, "\u0647")
    // Всё, что не является арабской буквой или пробелом
    .replace(/[^\u0621-\u064A\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Варианты нормализованного слова для сравнения: с ٰ как ا и без него (عَلَىٰ / هَٰذَا),
 * а также мягкий вариант без расхождений в хамзах (ء ؤ ئ) и двойного алифа (ءَا → ا).
 */
function arabicVariants(text: string): string[] {
  const set = new Set<string>();
  for (const base of [normalizeArabic(text, true), normalizeArabic(text, false)]) {
    const compact = base.replace(/\s+/g, "");
    if (!compact) continue;
    set.add(compact);
    set.add(
      compact
        .replace(/\u0621/g, "")
        .replace(/\u0624/g, "\u0648")
        .replace(/\u0626/g, "\u064A")
        .replace(/\u0627{2,}/g, "\u0627")
    );
  }
  set.delete("");
  return Array.from(set);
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

/** Сходство двух слов от 0 до 1: 1 − расстояние Левенштейна / длина более длинного слова (лучший из вариантов) */
function wordSimilarity(spokenRaw: string, expectedRaw: string): number {
  const spokenVariants = arabicVariants(spokenRaw);
  const expectedVariants = arabicVariants(expectedRaw);
  let best = 0;
  for (const s of spokenVariants) {
    for (const e of expectedVariants) {
      const maxLen = Math.max(s.length, e.length);
      if (!maxLen) continue;
      const sim = 1 - levenshtein(s, e) / maxLen;
      if (sim > best) best = sim;
      if (best === 1) return 1;
    }
  }
  return best;
}

function wordsMatch(spokenRaw: string, expectedRaw: string): boolean {
  return wordSimilarity(spokenRaw, expectedRaw) >= SIMILARITY_THRESHOLD;
}

interface SpokenToken {
  text: string;
  /** Слово подтверждено распознавателем (isFinal) */
  isFinal: boolean;
}

type MatchOutcome =
  | { kind: "completed" }
  | { kind: "progress"; matched: number; pending: number | null }
  | { kind: "error"; matched: number; expectedIdx: number; heard: string; skipped: boolean };

/**
 * Сопоставление распознанного потока с ожидаемыми словами аята.
 * Ошибка фиксируется только для подтверждённого слова: isFinal или уже распознано следующее слово.
 * Незавершённое (interim) последнее слово не считается ошибкой — оно помечается как «слушаю...».
 */
function evaluateReading(tokens: SpokenToken[], expected: string[]): MatchOutcome {
  let s = 0;
  let e = 0;
  let pending: number | null = null;

  while (s < tokens.length && e < expected.length) {
    const tok = tokens[s];
    const confirmed = tok.isFinal || s < tokens.length - 1;

    if (wordsMatch(tok.text, expected[e])) {
      s++;
      e++;
      continue;
    }
    // Распознаватель разбил одно слово на два (يَٰٓأَيُّهَا → يا أيها, وَ + слово)
    if (s + 1 < tokens.length && wordsMatch(tok.text + tokens[s + 1].text, expected[e])) {
      s += 2;
      e++;
      continue;
    }
    // Распознаватель слил два слова аята в одно
    if (e + 1 < expected.length && wordsMatch(tok.text, expected[e] + expected[e + 1])) {
      s++;
      e += 2;
      continue;
    }
    // Слово N пропущено: произнесено слово N+1
    if (e + 1 < expected.length && wordsMatch(tok.text, expected[e + 1])) {
      if (confirmed) {
        return { kind: "error", matched: e, expectedIdx: e, heard: tok.text, skipped: true };
      }
      pending = e;
      break;
    }
    // Слово ещё произносится (промежуточный результат) — ждём, не ругаем
    if (!confirmed) {
      pending = e;
      break;
    }
    return { kind: "error", matched: e, expectedIdx: e, heard: tok.text, skipped: false };
  }

  if (e >= expected.length) return { kind: "completed" };
  return { kind: "progress", matched: e, pending };
}

/** Оценка исхода: любой исход без ошибки лучше исхода с ошибкой */
function outcomeScore(outcome: MatchOutcome): number {
  if (outcome.kind === "completed") return 1_000_000;
  if (outcome.kind === "progress") return 10_000 + outcome.matched;
  return outcome.matched;
}

/** Сборка слов распознанного потока; altForLast — номер альтернативы для последнего результата */
function buildSpokenTokens(
  event: SpeechRecognitionEventLike,
  altForLast: number
): { tokens: SpokenToken[]; transcript: string } {
  const segments: SpokenToken[] = [];
  const count = event.results.length;

  for (let i = 0; i < count; i++) {
    const result = event.results[i];
    const altIdx = i === count - 1 && altForLast < result.length ? altForLast : 0;
    const text = (result[altIdx]?.transcript ?? "").trim();
    if (!text) continue;

    // Chrome на Android повторяет весь накопленный текст в каждом новом результате — не дублируем
    const prev = segments[segments.length - 1];
    if (prev) {
      const prevNorm = normalizeArabic(prev.text);
      const curNorm = normalizeArabic(text);
      if (prevNorm && curNorm.startsWith(prevNorm)) {
        segments[segments.length - 1] = { text, isFinal: Boolean(result.isFinal) };
        continue;
      }
    }
    segments.push({ text, isFinal: Boolean(result.isFinal) });
  }

  const tokens: SpokenToken[] = [];
  for (const seg of segments) {
    for (const word of seg.text.split(/\s+/)) {
      if (normalizeArabic(word)) tokens.push({ text: word, isFinal: seg.isFinal });
    }
  }
  return { tokens, transcript: segments.map((seg) => seg.text).join(" ") };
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

  const expectedWords = useMemo(
    () => speakableIndices.map((idx) => words[idx]),
    [speakableIndices, words]
  );

  const [speechSupported, setSpeechSupported] = useState<boolean>(true);
  const [phase, setPhase] = useState<TutorPhase>("idle");
  const [matchedSpeakableCount, setMatchedSpeakableCount] = useState(0);
  const [errorWordIndex, setErrorWordIndex] = useState<number | null>(null);
  const [errorRule, setErrorRule] = useState<TajweedRuleInfo | null>(null);
  const [errorSkipped, setErrorSkipped] = useState(false);
  // Порядковый номер слова, которое сейчас произносится (interim) — подсвечивается «слушаю...»
  const [pendingOrder, setPendingOrder] = useState<number | null>(null);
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
    setErrorSkipped(false);
    setPendingOrder(null);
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
    (wordIdx: number, heardWord: string, skipped: boolean) => {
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
      setErrorSkipped(skipped);
      setPendingOrder(null);
      setStatusMessage(
        skipped
          ? `Пропущено слово — вместо него услышано следующее: «${heardWord}»`
          : `Вместо этого слова услышано: «${heardWord}»`
      );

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
            skipped
              ? `Пропущено слово. ${rule.title}. ${rule.explanation}`
              : `Ошибка. ${rule.title}. ${rule.explanation}`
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
    setErrorSkipped(false);
    setPendingOrder(null);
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
        const resultCount = event.results.length;
        if (!resultCount) return;

        // Пробуем альтернативы последнего результата и берём лучший исход (меньше ложных ошибок)
        const lastResult = event.results[resultCount - 1];
        const altCount = Math.max(1, Math.min(lastResult?.length ?? 1, 3));
        let best: MatchOutcome | null = null;
        let bestTranscript = "";

        for (let alt = 0; alt < altCount; alt++) {
          const { tokens, transcript } = buildSpokenTokens(event, alt);
          if (!tokens.length) continue;
          const outcome = evaluateReading(tokens, expectedWords);
          if (!best || outcomeScore(outcome) > outcomeScore(best)) {
            best = outcome;
            bestTranscript = transcript;
          }
          if (outcome.kind === "completed") break;
        }

        if (!best) return;
        setSpokenDebug(bestTranscript);

        if (best.kind === "completed") {
          setMatchedSpeakableCount(expectedWords.length);
          setPendingOrder(null);
          phaseRef.current = "completed";
          setPhase("completed");
          stopRecognition();
          return;
        }

        if (best.kind === "error") {
          setMatchedSpeakableCount(best.matched);
          triggerWordError(speakableIndices[best.expectedIdx], best.heard, best.skipped);
          return;
        }

        setMatchedSpeakableCount(best.matched);
        setPendingOrder(best.pending);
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
    expectedWords,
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
    setPendingOrder(null);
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
          const isPending =
            phase === "listening" && order !== undefined && order === pendingOrder;
          const isCurrent =
            phase === "listening" &&
            !isPending &&
            order !== undefined &&
            order === matchedSpeakableCount;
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
          } else if (isPending) {
            wordStyle = isDark
              ? "animate-pulse border-sky-400/60 bg-sky-500/20 text-sky-200"
              : "animate-pulse border-sky-400 bg-sky-100 text-sky-800";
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
              title={isPending ? "слушаю..." : isError && errorSkipped ? "Пропущено слово" : undefined}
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
          <span className="text-sky-400">● Слушаю...</span>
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
              {errorSkipped && (
                <span className="rounded-md bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  Пропущено слово
                </span>
              )}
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

      {/* Отладочная строка: как микрофон услышал произношение */}
      {spokenDebug && (
        <p className={`mt-3 break-words text-[11px] ${isDark ? "text-slate-500" : "text-stone-400"}`}>
          Услышано:{" "}
          <span dir="rtl" lang="ar" className="font-arabic text-xs">
            {spokenDebug}
          </span>
        </p>
      )}
    </div>
  );
}
