// Unit tests for the pure server stats logic (src/server/core/stats.ts).
// Run: npm run test:unit
// Only the Redis-free pure functions are tested here: `getUserStats`,
// `saveUserStats` and `recordGame` need a live Devvit Redis and are
// therefore verified by playtest, not by this file (see the note in
// src/server/routes/api.test.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { UserStats } from "../../shared/api.ts";
import {
  STATS_KEY_PREFIX,
  applyGameResult,
  emptyStats,
  isValidDateString,
  parseStoredStats,
  previousDay,
  statsKey,
  toStatsResponse,
} from "./stats.ts";

const stats = (
  overrides: Partial<UserStats> = {},
): UserStats => ({
  gamesPlayed: 0,
  wins: 0,
  currentStreak: 0,
  maxStreak: 0,
  lastPlayedDate: null,
  ...overrides,
});

test("statsKey: prefixes the user id", () => {
  assert.equal(STATS_KEY_PREFIX, "tkh:stats:");
  assert.equal(statsKey("t2_abc"), "tkh:stats:t2_abc");
});

test("emptyStats: all counters zero, no last played date", () => {
  assert.deepEqual(emptyStats(), {
    gamesPlayed: 0,
    wins: 0,
    currentStreak: 0,
    maxStreak: 0,
    lastPlayedDate: null,
  });
});

test("toStatsResponse: maps both field namings from the same values", () => {
  const res = toStatsResponse(
    stats({
      gamesPlayed: 5,
      wins: 3,
      currentStreak: 2,
      maxStreak: 4,
      lastPlayedDate: "2026-12-07",
    }),
  );
  assert.equal(res.type, "stats");
  assert.equal(res.gamesPlayed, 5);
  assert.equal(res.gamesWon, 3);
  assert.equal(res.wins, 3);
  assert.equal(res.streak, 2);
  assert.equal(res.currentStreak, 2);
  assert.equal(res.bestStreak, 4);
  assert.equal(res.maxStreak, 4);
  assert.equal(res.lastPlayedDate, "2026-12-07");
});

test("isValidDateString: accepts real calendar dates", () => {
  assert.equal(isValidDateString("2026-12-07"), true);
  assert.equal(isValidDateString("2024-02-29"), true); // leap day
  assert.equal(isValidDateString("2026-01-01"), true);
});

test("isValidDateString: rejects impossible or malformed dates", () => {
  assert.equal(isValidDateString("2026-02-30"), false);
  assert.equal(isValidDateString("2025-02-29"), false); // not a leap year
  assert.equal(isValidDateString("2026-13-01"), false);
  assert.equal(isValidDateString("2026-00-10"), false);
  assert.equal(isValidDateString("2026-12-00"), false);
  assert.equal(isValidDateString("2026-12-32"), false);
  assert.equal(isValidDateString("2026-12-7"), false);
  assert.equal(isValidDateString("7 Dec 2026"), false);
  assert.equal(isValidDateString(""), false);
  assert.equal(isValidDateString(null), false);
  assert.equal(isValidDateString(undefined), false);
  assert.equal(isValidDateString(20261207), false);
  assert.equal(isValidDateString({}), false);
});

test("previousDay: steps back one calendar day, across boundaries", () => {
  assert.equal(previousDay("2026-12-08"), "2026-12-07");
  assert.equal(previousDay("2026-12-01"), "2026-11-30");
  assert.equal(previousDay("2026-01-01"), "2025-12-31");
  assert.equal(previousDay("2024-03-01"), "2024-02-29"); // leap year
  assert.equal(previousDay("2025-03-01"), "2025-02-28");
});

test("parseStoredStats: missing/empty blob -> empty stats", () => {
  assert.deepEqual(parseStoredStats(undefined), emptyStats());
  assert.deepEqual(parseStoredStats(""), emptyStats());
});

test("parseStoredStats: valid blob round-trips", () => {
  const stored = stats({
    gamesPlayed: 7,
    wins: 5,
    currentStreak: 3,
    maxStreak: 6,
    lastPlayedDate: "2026-12-07",
  });
  assert.deepEqual(parseStoredStats(JSON.stringify(stored)), stored);
});

test("parseStoredStats: fails closed to empty stats on corrupt input", () => {
  for (const raw of [
    "not json",
    "{bad",
    "null",
    "42",
    '"just a string"',
    "[1,2,3]",
    JSON.stringify({ gamesPlayed: -1, wins: 0, currentStreak: 0, maxStreak: 0, lastPlayedDate: null }),
    JSON.stringify({ gamesPlayed: 1.5, wins: 0, currentStreak: 0, maxStreak: 0, lastPlayedDate: null }),
    JSON.stringify({ gamesPlayed: "3", wins: 0, currentStreak: 0, maxStreak: 0, lastPlayedDate: null }),
    JSON.stringify({ gamesPlayed: 1, wins: 0, currentStreak: 0, maxStreak: 0, lastPlayedDate: "2026-02-30" }),
    JSON.stringify({ gamesPlayed: 1, wins: 0, currentStreak: 0, maxStreak: 0, lastPlayedDate: "yesterday" }),
    JSON.stringify({ gamesPlayed: 1, wins: 0, currentStreak: 0 }), // missing fields
  ]) {
    assert.deepEqual(parseStoredStats(raw), emptyStats(), `raw: ${raw}`);
  }
});

test("parseStoredStats: unknown extra fields are dropped, known fields kept", () => {
  const parsed = parseStoredStats(
    JSON.stringify({
      gamesPlayed: 1,
      wins: 0,
      currentStreak: 0,
      maxStreak: 0,
      lastPlayedDate: null,
      hacked: true,
    }),
  );
  assert.deepEqual(parsed, {
    gamesPlayed: 1,
    wins: 0,
    currentStreak: 0,
    maxStreak: 0,
    lastPlayedDate: null,
  });
});

test("applyGameResult: same-day replay is not double-counted", () => {
  const prev = stats({
    gamesPlayed: 4,
    wins: 3,
    currentStreak: 2,
    maxStreak: 2,
    lastPlayedDate: "2026-12-07",
  });
  const next = applyGameResult(prev, { won: true, date: "2026-12-07" });
  assert.equal(next, prev); // identical object returned, unchanged
  const lost = applyGameResult(prev, { won: false, date: "2026-12-07" });
  assert.equal(lost, prev);
});

test("applyGameResult: first win starts a streak of 1", () => {
  const next = applyGameResult(emptyStats(), { won: true, date: "2026-12-07" });
  assert.deepEqual(next, {
    gamesPlayed: 1,
    wins: 1,
    currentStreak: 1,
    maxStreak: 1,
    lastPlayedDate: "2026-12-07",
  });
});

test("applyGameResult: win on the next day extends the streak", () => {
  const prev = stats({
    gamesPlayed: 2,
    wins: 2,
    currentStreak: 2,
    maxStreak: 2,
    lastPlayedDate: "2026-12-07",
  });
  const next = applyGameResult(prev, { won: true, date: "2026-12-08" });
  assert.equal(next.currentStreak, 3);
  assert.equal(next.maxStreak, 3);
  assert.equal(next.gamesPlayed, 3);
  assert.equal(next.wins, 3);
  assert.equal(next.lastPlayedDate, "2026-12-08");
});

test("applyGameResult: win after a gap restarts the streak at 1", () => {
  const prev = stats({
    gamesPlayed: 2,
    wins: 2,
    currentStreak: 2,
    maxStreak: 5,
    lastPlayedDate: "2026-12-07",
  });
  const next = applyGameResult(prev, { won: true, date: "2026-12-10" });
  assert.equal(next.currentStreak, 1);
  assert.equal(next.maxStreak, 5); // best streak is kept
  assert.equal(next.gamesPlayed, 3);
});

test("applyGameResult: loss resets the streak to 0 but keeps the best", () => {
  const prev = stats({
    gamesPlayed: 2,
    wins: 2,
    currentStreak: 2,
    maxStreak: 4,
    lastPlayedDate: "2026-12-07",
  });
  const next = applyGameResult(prev, { won: false, date: "2026-12-08" });
  assert.deepEqual(next, {
    gamesPlayed: 3,
    wins: 2,
    currentStreak: 0,
    maxStreak: 4,
    lastPlayedDate: "2026-12-08",
  });
});

test("applyGameResult: first game ever is a loss", () => {
  const next = applyGameResult(emptyStats(), { won: false, date: "2026-12-07" });
  assert.deepEqual(next, {
    gamesPlayed: 1,
    wins: 0,
    currentStreak: 0,
    maxStreak: 0,
    lastPlayedDate: "2026-12-07",
  });
});
