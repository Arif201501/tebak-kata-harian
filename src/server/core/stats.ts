import { redis } from '@devvit/web/server';
import type { StatsResponse, UserStats } from '../../shared/api.ts';

/**
 * Tebak Kata Harian per-user statistics, stored in Redis as one JSON string
 * per user. The key never leaves the server: it is built from the Devvit
 * context user id, never from client input, and never echoed in responses.
 */
export const STATS_KEY_PREFIX = 'tkh:stats:';

export const statsKey = (userId: string): string =>
  `${STATS_KEY_PREFIX}${userId}`;

export const emptyStats = (): UserStats => ({
  gamesPlayed: 0,
  wins: 0,
  currentStreak: 0,
  maxStreak: 0,
  lastPlayedDate: null,
});

/**
 * Map stored stats to the API response: the full superset carrying both
 * field namings (server spec: wins/currentStreak/maxStreak; client:
 * gamesWon/streak/bestStreak) plus the `type: 'stats'` discriminator.
 */
export const toStatsResponse = (stats: UserStats): StatsResponse => ({
  type: 'stats',
  streak: stats.currentStreak,
  bestStreak: stats.maxStreak,
  gamesPlayed: stats.gamesPlayed,
  gamesWon: stats.wins,
  lastPlayedDate: stats.lastPlayedDate,
  wins: stats.wins,
  currentStreak: stats.currentStreak,
  maxStreak: stats.maxStreak,
});

export type GameResult = {
  won: boolean;
  /** Puzzle day in YYYY-MM-DD. */
  date: string;
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Strict YYYY-MM-DD check: correct shape and a real calendar date. */
export const isValidDateString = (value: unknown): value is string => {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
    return false;
  }
  const parts = value.split('-').map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (year === undefined || month === undefined || day === undefined) {
    return false;
  }
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
};

/** Calendar day before `date` (YYYY-MM-DD), computed in UTC. */
export const previousDay = (date: string): string => {
  const parts = date.split('-').map(Number);
  const year = parts[0] ?? 0;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  const prev = new Date(Date.UTC(year, month - 1, day - 1));
  return prev.toISOString().slice(0, 10);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isNonNegativeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

/**
 * Parse a stored stats JSON blob. Any corrupt or wrong-shaped value fails
 * closed to empty stats instead of throwing or leaking stored content.
 */
export const parseStoredStats = (raw: string | undefined): UserStats => {
  if (!raw) {
    return emptyStats();
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return emptyStats();
    }
    const { gamesPlayed, wins, currentStreak, maxStreak, lastPlayedDate } =
      parsed;
    if (
      !isNonNegativeInteger(gamesPlayed) ||
      !isNonNegativeInteger(wins) ||
      !isNonNegativeInteger(currentStreak) ||
      !isNonNegativeInteger(maxStreak) ||
      !(lastPlayedDate === null || isValidDateString(lastPlayedDate))
    ) {
      return emptyStats();
    }
    return {
      gamesPlayed,
      wins,
      currentStreak,
      maxStreak,
      lastPlayedDate,
    };
  } catch {
    return emptyStats();
  }
};

/**
 * Pure streak logic. Same-day replays are not double-counted: when `date`
 * equals the stored lastPlayedDate the previous stats are returned
 * unchanged. A win on the day after the last played day extends the
 * streak, a win after a gap restarts it at 1, and a loss resets it to 0.
 */
export const applyGameResult = (
  previous: UserStats,
  result: GameResult
): UserStats => {
  if (result.date === previous.lastPlayedDate) {
    return previous;
  }
  const currentStreak = !result.won
    ? 0
    : previous.lastPlayedDate === previousDay(result.date)
      ? previous.currentStreak + 1
      : 1;
  return {
    gamesPlayed: previous.gamesPlayed + 1,
    wins: previous.wins + (result.won ? 1 : 0),
    currentStreak,
    maxStreak: Math.max(previous.maxStreak, currentStreak),
    lastPlayedDate: result.date,
  };
};

export const getUserStats = async (userId: string): Promise<UserStats> => {
  const raw = await redis.get(statsKey(userId));
  return parseStoredStats(raw);
};

export const saveUserStats = async (
  userId: string,
  stats: UserStats
): Promise<void> => {
  await redis.set(statsKey(userId), JSON.stringify(stats));
};

/** Load, apply the streak rules, and persist. Returns the latest stats. */
export const recordGame = async (
  userId: string,
  result: GameResult
): Promise<UserStats> => {
  const previous = await getUserStats(userId);
  const next = applyGameResult(previous, result);
  if (next !== previous) {
    await saveUserStats(userId, next);
  }
  return next;
};
