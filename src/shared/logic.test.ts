// Unit tests for the SUBMITTED game logic (src/shared/logic.ts).
// Run: npm run test:unit
// These tests import the file that actually ships in the app — not the
// staging copy — so a change to the submitted logic is caught here.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ANSWERS, VALID } from "./words.ts";
import {
  EPOCH_DATE,
  MAX_GUESSES,
  WORD_LENGTH,
  createGame,
  dayNumber,
  evaluateGuess,
  formatLocalDate,
  formatShareResult,
  getDailyWord,
  getTodayWord,
  hashDate,
  isAnswerWord,
  isGameOver,
  isValidWord,
  shareEmojiRow,
  submitGuess,
} from "./logic.ts";

test("word lists: ANSWERS has 1500-2500 entries", () => {
  assert.ok(
    ANSWERS.length >= 1500 && ANSWERS.length <= 2500,
    `got ${ANSWERS.length}`,
  );
});

test("word lists: VALID is larger than ANSWERS", () => {
  assert.ok(VALID.length > ANSWERS.length, `VALID=${VALID.length}`);
});

test("word lists: all words are lowercase 5 letters a-z", () => {
  for (const w of [...ANSWERS, ...VALID]) {
    assert.match(w, /^[a-z]{5}$/, w);
  }
});

test("word lists: no duplicate ANSWERS", () => {
  assert.equal(new Set(ANSWERS).size, ANSWERS.length);
});

test("word lists: no duplicate VALID", () => {
  assert.equal(new Set(VALID).size, VALID.length);
});

test("word lists: every ANSWER is in VALID", () => {
  const v = new Set(VALID);
  for (const w of ANSWERS) assert.ok(v.has(w), w);
});

test("word lists: VALID covers common English words (EBONY regression)", () => {
  // Playtest 6 Dec: "EBONY" was rejected as "Not in word list" because the
  // old VALID list (3,013 words) was too thin. VALID now comes from the
  // canonical Wordle guess list (see tools/expand_valid.py).
  assert.equal(isValidWord("ebony"), true);
  assert.equal(isAnswerWord("ebony"), false);
  // QC (Dec 2026): "vetos" is a common English word the canonical list
  // lacks; it is restored explicitly (see tools/expand_valid.py).
  assert.equal(isValidWord("vetos"), true);
  assert.equal(isAnswerWord("vetos"), false);
  for (const w of ["zebra", "piano", "ghost", "fjord"]) {
    assert.equal(isValidWord(w), true, w);
  }
});

test("word lists: VALID is a full guess list (>= 8000)", () => {
  // The canonical Wordle guess list is ~15k words; the old 3,013-word list
  // rejected common words. Anything under 8,000 is too thin.
  assert.ok(
    VALID.length >= 8000,
    `VALID=${VALID.length} — the guess list is too thin`,
  );
});

test("word lists: no profanity in lists", () => {
  const bad = new Set([
    "fuck", "fucks", "shit", "shits", "cunt", "cunts", "bitch", "whore",
    "sluts", "twats", "wanks", "dicks", "cocks", "prick", "asses", "boobs",
    "turds", "craps", "damns", "hells", "porns", "penis", "feces", "semen",
    "pubic", "spunk", "horny",
  ]);
  for (const w of [...ANSWERS, ...VALID]) assert.ok(!bad.has(w), w);
});

test("determinism: same date -> same word", () => {
  const a = getDailyWord("2026-12-07");
  const b = getDailyWord("2026-12-07");
  assert.equal(a.word, b.word);
  assert.equal(a.dayNumber, b.dayNumber);
});

test("determinism: day numbers 2026-12-07=#1, 2026-12-08=#2, 2026-12-09=#3", () => {
  assert.equal(dayNumber("2026-12-07"), 1);
  assert.equal(dayNumber("2026-12-08"), 2);
  assert.equal(dayNumber("2026-12-09"), 3);
});

test("determinism: contest-window words are bends / adult / shock", () => {
  assert.equal(EPOCH_DATE, "2026-12-07");
  assert.equal(getDailyWord("2026-12-07").word, "bends");
  assert.equal(getDailyWord("2026-12-08").word, "adult");
  assert.equal(getDailyWord("2026-12-09").word, "shock");
});

test("determinism: 30 consecutive days, no back-to-back repeat, all distinct", () => {
  const words: string[] = [];
  for (let i = 0; i < 30; i++) {
    const d = new Date(Date.UTC(2026, 11, 7 + i));
    const iso = d.toISOString().slice(0, 10);
    const word = getDailyWord(iso).word;
    assert.ok(word !== undefined);
    words.push(word);
  }
  for (let i = 1; i < words.length; i++) {
    assert.notEqual(words[i], words[i - 1], `day ${i} == day ${i + 1}: ${words[i]}`);
  }
  assert.equal(new Set(words).size, 30, `only ${new Set(words).size} distinct in 30 days`);
});

test("determinism: different days -> different words (7 vs 8 Dec)", () => {
  assert.notEqual(getDailyWord("2026-12-07").word, getDailyWord("2026-12-08").word);
});

test("determinism: Date object uses local date", () => {
  const w1 = getDailyWord(new Date(2026, 11, 7, 12, 0, 0));
  assert.equal(w1.date, "2026-12-07");
  assert.equal(w1.dayNumber, 1);
});

test("determinism: hashDate is stable and formatLocalDate pads", () => {
  assert.equal(hashDate("2026-12-07"), hashDate("2026-12-07"));
  assert.notEqual(hashDate("2026-12-07"), hashDate("2026-12-08"));
  assert.equal(formatLocalDate(new Date(2026, 0, 5, 9, 0, 0)), "2026-01-05");
  assert.equal(getTodayWord(new Date(2026, 11, 8, 12, 0, 0)).word, "adult");
});

test("dayNumber: throws on malformed dates", () => {
  assert.throws(() => dayNumber("2026-12"), /invalid date/);
  assert.throws(() => dayNumber("not-a-date"), /invalid date/);
  assert.throws(() => dayNumber(""), /invalid date/);
});

const evaluateCases: Array<[string, string, string[]]> = [
  // [answer, guess, expected]
  ["apple", "paper", ["present", "present", "correct", "present", "absent"]],
  ["apple", "ppppp", ["absent", "correct", "correct", "absent", "absent"]],
  ["apple", "alpha", ["correct", "present", "correct", "absent", "absent"]],
  ["eerie", "eagle", ["correct", "absent", "absent", "absent", "correct"]],
  ["banal", "llama", ["present", "absent", "present", "absent", "present"]],
  ["sassy", "asses", ["present", "present", "correct", "absent", "present"]],
  ["level", "eaten", ["present", "absent", "absent", "correct", "absent"]],
  ["civic", "vivid", ["absent", "correct", "correct", "correct", "absent"]],
  ["crane", "crane", ["correct", "correct", "correct", "correct", "correct"]],
  ["crane", "blimp", ["absent", "absent", "absent", "absent", "absent"]],
];

for (const [answer, guess, expected] of evaluateCases) {
  test(`evaluateGuess: ${answer.toUpperCase()} vs ${guess.toUpperCase()}`, () => {
    assert.deepEqual(evaluateGuess(guess, answer), expected);
  });
}

test("evaluateGuess: case-insensitive, throws on wrong length", () => {
  assert.deepEqual(evaluateGuess("CRANE", "crane"), [
    "correct", "correct", "correct", "correct", "correct",
  ]);
  assert.throws(() => evaluateGuess("cran", "crane"), /5 letters/);
  assert.throws(() => evaluateGuess("crane", "cran"), /5 letters/);
});

test("isValidWord / isAnswerWord", () => {
  assert.equal(isValidWord("crane"), true);
  assert.equal(isValidWord("apple"), true);
  assert.equal(isValidWord("zzzzz"), false);
  assert.equal(isValidWord("crane1"), false);
  assert.equal(isValidWord("cran"), false);
  assert.equal(isValidWord("CRANE"), true);
  assert.equal(isAnswerWord("apple"), true);
  assert.equal(isAnswerWord("crane"), false);
});

test("game flow: win in 1 guess", () => {
  const g0 = createGame("2026-12-07");
  assert.equal(isGameOver(g0), false);
  const g1 = submitGuess(g0, g0.answer);
  assert.equal(g1.status, "won");
  assert.equal(g1.guesses.length, 1);
  assert.equal(isGameOver(g1), true);
});

test("game flow: loss after 6 wrong guesses", () => {
  let g = createGame("2026-12-07");
  const wrong = VALID.filter((w) => w !== g.answer).slice(0, MAX_GUESSES);
  assert.equal(wrong.length, MAX_GUESSES);
  for (const w of wrong) g = submitGuess(g, w);
  assert.equal(g.status, "lost");
  assert.equal(g.guesses.length, 6);
  assert.equal(isGameOver(g), true);
});

test("game flow: invalid guess throws, game-over guess throws", () => {
  const g0 = createGame("2026-12-07");
  assert.throws(() => submitGuess(g0, "zzzzz"), /not in the word list/);
  assert.throws(() => submitGuess(g0, "cran"), /5 letters/);
  const won = submitGuess(g0, g0.answer);
  assert.throws(() => submitGuess(won, "crane"), /already over/);
});

test("game flow: input state is not mutated", () => {
  const g0 = createGame("2026-12-07");
  submitGuess(g0, "crane");
  assert.equal(g0.guesses.length, 0);
  assert.equal(g0.status, "playing");
});

test("game flow: createGame carries day number and date", () => {
  const g = createGame("2026-12-08");
  assert.equal(g.dayNumber, 2);
  assert.equal(g.date, "2026-12-08");
  assert.equal(g.answer, "adult");
  assert.equal(g.guesses.length, 0);
  assert.equal(WORD_LENGTH, 5);
  assert.equal(MAX_GUESSES, 6);
});

test("share format: emoji rows map statuses correctly", () => {
  assert.equal(
    shareEmojiRow(["correct", "present", "absent", "correct", "present"]),
    "🟩🟨⬜🟩🟨",
  );
});

test("share format: 4/6 win share text", () => {
  // Build a 4-guess win against a fixed answer by playing real guesses.
  const g0 = createGame("2026-12-08"); // day #2
  const answer = g0.answer;
  // Use 3 wrong-but-valid guesses, then the answer.
  const wrong = VALID.filter((w) => w !== answer).slice(0, 3);
  let g = g0;
  for (const w of wrong) g = submitGuess(g, w);
  g = submitGuess(g, answer);
  assert.equal(g.status, "won");
  const text = formatShareResult(g, 3);
  const lines = text.split("\n");
  assert.equal(lines[0], `Tebak Kata Harian #2  4/6`);
  assert.equal(lines[5], "🟩🟩🟩🟩🟩"); // last row (the winning guess) is all green
  assert.ok(text.includes("🔥 Streak: 3"), text);
  assert.equal(lines.length, 8, text);
});

test("share format: loss share text shows 6/6, no streak line when streak=0", () => {
  let g = createGame("2026-12-09");
  const wrong = VALID.filter((w) => w !== g.answer).slice(0, 6);
  for (const w of wrong) g = submitGuess(g, w);
  const text = formatShareResult(g, 0);
  assert.ok(text.startsWith("Tebak Kata Harian #3  6/6"), text);
  assert.ok(!text.includes("Streak"), text);
});
