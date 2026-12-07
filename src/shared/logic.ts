// Tebak Kata Harian — game logic (Wordle-like, Indonesian daily word game).
// No server, no external fetch. Fully deterministic: the daily word is derived
// from the local calendar date (YYYY-MM-DD) via a stable hash into ANSWERS.
// Zero external dependencies.

import { ANSWERS, VALID } from "./words.ts";

export type LetterStatus = "correct" | "present" | "absent";
export type GameStatus = "playing" | "won" | "lost";

export const WORD_LENGTH = 5;
export const MAX_GUESSES = 6;
/** Day #1 of the game (contest window opens). */
export const EPOCH_DATE = "2026-12-07";

const VALID_SET: Set<string> = new Set(VALID);
const ANSWER_SET: Set<string> = new Set(ANSWERS);

/** True when the word is an acceptable guess (5 letters, in VALID). */
export function isValidWord(word: string): boolean {
  if (typeof word !== "string") return false;
  const w = word.toLowerCase();
  return w.length === WORD_LENGTH && VALID_SET.has(w);
}

/** True when the word can appear as a daily answer. */
export function isAnswerWord(word: string): boolean {
  if (typeof word !== "string") return false;
  return ANSWER_SET.has(word.toLowerCase());
}

/**
 * Score one guess against the answer, Wordle-style (two passes so duplicate
 * letters are handled correctly):
 *  1. Mark exact-position matches ('correct') first and remove them from the pool.
 *  2. Then mark remaining letters 'present' only while the answer still has an
 *     unmatched copy of that letter; everything else is 'absent'.
 *
 * Example: answer APPLE, guess PAPER ->
 *   [present, present, correct, present, absent]
 *   (P@0 yellow, P@2 green; the single remaining P is consumed by P@0.)
 * Example: answer APPLE, guess PPPPP ->
 *   [absent, correct, correct, absent, absent]
 *   (both P's in the answer are matched exactly; the extra P's are grey.)
 */
export function evaluateGuess(guess: string, answer: string): LetterStatus[] {
  const g = guess.toLowerCase();
  const a = answer.toLowerCase();
  if (g.length !== WORD_LENGTH || a.length !== WORD_LENGTH) {
    throw new Error(`guess and answer must both be ${WORD_LENGTH} letters`);
  }
  const result: LetterStatus[] = new Array<LetterStatus>(WORD_LENGTH).fill("absent");
  const remaining: Record<string, number> = {};
  // Pass 1: greens. charAt returns string (never undefined), so indexing is
  // safe under noUncheckedIndexedAccess once the length is validated above.
  for (let i = 0; i < WORD_LENGTH; i++) {
    const gc = g.charAt(i);
    const ac = a.charAt(i);
    if (gc === ac) {
      result[i] = "correct";
    } else {
      remaining[ac] = (remaining[ac] ?? 0) + 1;
    }
  }
  // Pass 2: yellows, limited by what is left unmatched in the answer.
  for (let i = 0; i < WORD_LENGTH; i++) {
    if (result[i] === "correct") continue;
    const ch = g.charAt(i);
    if ((remaining[ch] ?? 0) > 0) {
      result[i] = "present";
      remaining[ch] = (remaining[ch] ?? 0) - 1;
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Daily word (deterministic)
// ---------------------------------------------------------------------------

/** FNV-1a 32-bit hash. Stable across platforms (Math.imul is deterministic). */
export function hashDate(dateStr: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < dateStr.length; i++) {
    h ^= dateStr.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Local calendar date as YYYY-MM-DD (device timezone, per spec). */
export function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Day number: 2026-12-07 is day #1. Computed in UTC from the calendar date so
 * daylight-saving changes cannot shift the number.
 */
export function dayNumber(dateStr: string): number {
  const epoch = Date.UTC(2026, 11, 7); // 2026-12-07
  const parts = dateStr.split("-").map(Number);
  const [y, m, d] = parts;
  if (
    parts.length !== 3 ||
    y === undefined ||
    m === undefined ||
    d === undefined ||
    Number.isNaN(y) ||
    Number.isNaN(m) ||
    Number.isNaN(d)
  ) {
    throw new Error(`invalid date: ${dateStr}`);
  }
  const t = Date.UTC(y, m - 1, d);
  return Math.floor((t - epoch) / 86400000) + 1;
}

export interface DailyWord {
  /** The answer word (lowercase). */
  word: string;
  /** Day number, 2026-12-07 = #1. */
  dayNumber: number;
  /** Calendar date used, YYYY-MM-DD. */
  date: string;
}

/**
 * The word for a given day. Accepts a Date (local date is used) or a
 * "YYYY-MM-DD" string. Same date -> same word for every player, no server.
 */
export function getDailyWord(date: Date | string): DailyWord {
  const dateStr = typeof date === "string" ? date : formatLocalDate(date);
  const idx = hashDate(dateStr) % ANSWERS.length;
  const word = ANSWERS[idx];
  if (word === undefined) {
    throw new Error(`no answer word for date ${dateStr}`);
  }
  return { word, dayNumber: dayNumber(dateStr), date: dateStr };
}

/** Today's word, from the device's local date. */
export function getTodayWord(now: Date = new Date()): DailyWord {
  return getDailyWord(now);
}

// ---------------------------------------------------------------------------
// Game state
// ---------------------------------------------------------------------------

export interface GuessResult {
  guess: string;
  statuses: LetterStatus[];
}

export interface GameState {
  answer: string;
  dayNumber: number;
  date: string;
  guesses: GuessResult[];
  status: GameStatus;
}

export function createGame(date: Date | string): GameState {
  const daily = getDailyWord(date);
  return {
    answer: daily.word,
    dayNumber: daily.dayNumber,
    date: daily.date,
    guesses: [],
    status: "playing",
  };
}

export function isGameOver(state: GameState): boolean {
  return state.status !== "playing";
}

/**
 * Submit a guess. Returns a NEW state (the input is not mutated).
 * Throws on: game already over, wrong length, word not in VALID.
 */
export function submitGuess(state: GameState, rawGuess: string): GameState {
  if (state.status !== "playing") {
    throw new Error("game is already over");
  }
  const guess = rawGuess.toLowerCase();
  if (guess.length !== WORD_LENGTH) {
    throw new Error(`guess must be ${WORD_LENGTH} letters`);
  }
  if (!isValidWord(guess)) {
    throw new Error(`"${rawGuess}" is not in the word list`);
  }
  const statuses = evaluateGuess(guess, state.answer);
  const guesses = [...state.guesses, { guess, statuses }];
  const won = statuses.every((s) => s === "correct");
  const status: GameStatus = won
    ? "won"
    : guesses.length >= MAX_GUESSES
      ? "lost"
      : "playing";
  return { ...state, guesses, status };
}

// ---------------------------------------------------------------------------
// Share format (for posting the result as a Reddit comment)
// ---------------------------------------------------------------------------

const EMOJI: Record<LetterStatus, string> = {
  correct: "\u{1F7E9}", // 🟩
  present: "\u{1F7E8}", // 🟨
  absent: "\u2B1C", // ⬜
};

export function shareEmojiRow(statuses: LetterStatus[]): string {
  return statuses.map((s) => EMOJI[s]).join("");
}

/**
 * Share text, e.g. for a 4/6 win with streak 3:
 *
 *   Tebak Kata Harian #2  4/6
 *
 *   ⬜⬜🟨⬜🟩
 *   🟨⬜⬜🟩⬜
 *   ⬜🟩🟩⬜⬜
 *   🟩🟩🟩🟩🟩
 *
 *   🔥 Streak: 3
 *
 * Header shows guesses used / 6 (for a loss it is also X/6, e.g. 6/6).
 * `streak` is the player's current win streak (0 hides the streak line).
 */
export function formatShareResult(state: GameState, streak = 0): string {
  const used = state.guesses.length;
  const lines: string[] = [
    `Tebak Kata Harian #${state.dayNumber}  ${used}/${MAX_GUESSES}`,
    "",
    ...state.guesses.map((g) => shareEmojiRow(g.statuses)),
  ];
  if (streak > 0) {
    lines.push("", `\u{1F525} Streak: ${streak}`);
  }
  return lines.join("\n");
}
