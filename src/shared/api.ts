export type InitResponse = {
  type: 'init';
  postId: string;
  count: number;
  username: string;
};

// ---------------------------------------------------------------------------
// Tebak Kata Harian — stats + share contract (client <-> server).
// Server implements GET /api/stats and POST /api/stats, POST /api/share.
// The client treats the server as a sync/backup: localStorage stays usable
// when the server is unreachable, and a finished game is reported once.
// ---------------------------------------------------------------------------

export type StatsResponse = {
  type: 'stats';
  streak: number;
  bestStreak: number;
  gamesPlayed: number;
  gamesWon: number;
  /** Last played date, YYYY-MM-DD, or null when no game has been recorded. */
  lastPlayedDate: string | null;
  /**
   * Aliases of the same values under the server spec names, so both the
   * client (streak/bestStreak/gamesWon) and the server spec
   * (currentStreak/maxStreak/wins) read the same response. The server
   * always returns the full superset; clients may read either naming.
   */
  wins: number;
  currentStreak: number;
  maxStreak: number;
};

export type StatsUpdateRequest = {
  /** True when the player guessed the word; false on a loss. */
  won: boolean;
  /** Guesses used (1-6). */
  guesses: number;
  /** Game date, YYYY-MM-DD. */
  date: string;
};

export type StatsUpdateResponse = {
  type: 'stats';
  streak: number;
  bestStreak: number;
  gamesPlayed: number;
  gamesWon: number;
};

export type ShareRequest = {
  postId: string;
  /** Full share text, e.g. "Tebak Kata Harian #2  4/6\n\n🟩...". */
  text: string;
};

export type ShareResponse = {
  type: 'share';
  ok: boolean;
  /** Id of the comment the app posted (t1_...). */
  commentId: string;
};

/**
 * Server-side storage shape for one user's stats (one JSON blob in Redis,
 * key `tkh:stats:<userId>`). The API returns this mapped to StatsResponse
 * (same values, both field namings) via `toStatsResponse` in server core.
 */
export type UserStats = {
  gamesPlayed: number;
  wins: number;
  currentStreak: number;
  maxStreak: number;
  /** YYYY-MM-DD of the last day the user played, or null if never played. */
  lastPlayedDate: string | null;
};
