import './index.css';

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { showToast } from '@devvit/web/client';
import type {
  InitResponse,
  StatsResponse,
  StatsUpdateRequest,
} from '../shared/api';
import {
  MAX_GUESSES,
  WORD_LENGTH,
  createGame,
  formatShareResult,
  isValidWord,
  submitGuess,
} from '../shared/logic';
import type { GameState, LetterStatus } from '../shared/logic';

// ---------------------------------------------------------------------------
// Tebak Kata Harian — daily 5-letter word puzzle (Wordle-style).
// The daily word is deterministic (see src/shared/logic.ts): same date ->
// same word for every player, no server round-trip needed to play.
// Today's game is saved in localStorage under a per-date key; stats are
// kept locally and synced to the server (GET/POST /api/stats) as a backup.
// Sharing posts the emoji grid as a comment via POST /api/share.
// ---------------------------------------------------------------------------

const STATS_KEY = 'tkh:stats';

type LocalStats = {
  streak: number;
  bestStreak: number;
  played: number;
  wins: number;
  lastDate: string | null;
};

type SavedGame = {
  guesses: string[];
  reported: boolean;
};

const gameKey = (date: string): string => `tkh:game:${date}`;

const emptyStats = (): LocalStats => ({
  streak: 0,
  bestStreak: 0,
  played: 0,
  wins: 0,
  lastDate: null,
});

/** Narrows an unknown JSON value to a string-keyed record (no cast). */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const loadStats = (): LocalStats => {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return emptyStats();
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return emptyStats();
    const num = (key: 'streak' | 'bestStreak' | 'played' | 'wins'): number => {
      if (!(key in parsed)) return 0;
      const v: unknown = parsed[key];
      return typeof v === 'number' && Number.isFinite(v)
        ? Math.max(0, Math.floor(v))
        : 0;
    };
    let lastDate: string | null = null;
    if ('lastDate' in parsed) {
      const v: unknown = parsed.lastDate;
      if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) lastDate = v;
    }
    return {
      streak: num('streak'),
      bestStreak: num('bestStreak'),
      played: num('played'),
      wins: num('wins'),
      lastDate,
    };
  } catch {
    return emptyStats();
  }
};

const saveStats = (stats: LocalStats): void => {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Storage unavailable (e.g. private mode) — game still works in memory.
  }
};

const loadSavedGame = (date: string): SavedGame | null => {
  try {
    const raw = localStorage.getItem(gameKey(date));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    if (!('guesses' in parsed)) return null;
    const guesses: unknown = parsed.guesses;
    if (!Array.isArray(guesses)) return null;
    const words: string[] = [];
    for (const g of guesses) {
      if (typeof g !== 'string') return null;
      words.push(g);
    }
    const reported = 'reported' in parsed && parsed.reported === true;
    return { guesses: words, reported };
  } catch {
    return null;
  }
};

/** True when `prev` is the calendar day right before `today` (YYYY-MM-DD). */
const isYesterday = (prev: string | null, today: string): boolean => {
  if (!prev) return false;
  const t = Date.parse(`${today}T00:00:00Z`) - 86400000;
  if (Number.isNaN(t)) return false;
  return prev === new Date(t).toISOString().slice(0, 10);
};

const KEY_ROWS: string[][] = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BACKSPACE'],
];

const TILE_BG: Record<LetterStatus | 'empty' | 'typing', string> = {
  correct: 'bg-[#6aaa64] border-[#6aaa64] text-white',
  present: 'bg-[#c9b458] border-[#c9b458] text-white',
  absent: 'bg-[#787c7e] border-[#787c7e] text-white',
  empty: 'bg-white dark:bg-gray-900 border-[#d3d6da] dark:border-[#3a3a3c]',
  typing:
    'bg-white dark:bg-gray-900 border-[#878a8c] dark:border-[#565758] text-gray-900 dark:text-white',
};

const KEY_BG: Record<LetterStatus | 'unused', string> = {
  correct: 'bg-[#6aaa64] text-white',
  present: 'bg-[#c9b458] text-white',
  absent: 'bg-[#787c7e] text-white',
  unused: 'bg-[#d3d6da] dark:bg-[#818384] text-gray-900 dark:text-white',
};

const KEY_RANK: Record<LetterStatus, number> = {
  absent: 0,
  present: 1,
  correct: 2,
};

export const App = () => {
  // Restore today's game from localStorage (or start fresh).
  const [game, setGame] = useState<GameState>(() => {
    const fresh = createGame(new Date());
    const saved = loadSavedGame(fresh.date);
    if (!saved) return fresh;
    let restored = fresh;
    try {
      for (const w of saved.guesses) restored = submitGuess(restored, w);
    } catch {
      return fresh;
    }
    return restored;
  });
  const [reported, setReported] = useState<boolean>(() => {
    const date = createGame(new Date()).date;
    return loadSavedGame(date)?.reported ?? false;
  });
  const [stats, setStats] = useState<LocalStats>(() => loadStats());
  const [current, setCurrent] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [postId, setPostId] = useState<string | null>(null);
  const [username, setUsername] = useState<string | null>(null);
  const [shareState, setShareState] = useState<'idle' | 'sharing' | 'shared'>(
    'idle'
  );
  const msgTimer = useRef<number | null>(null);

  // Persist today's game on every change.
  useEffect(() => {
    try {
      localStorage.setItem(
        gameKey(game.date),
        JSON.stringify({
          guesses: game.guesses.map((g) => g.guess),
          reported,
        })
      );
    } catch {
      // Storage unavailable — game still works in memory.
    }
  }, [game, reported]);

  // Template pattern: postId + username come from GET /api/init (the
  // template's fetch-based client -> server pattern, kept as-is).
  // Stats come from GET /api/stats; the server copy is adopted only when
  // this device has no local history yet.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch('/api/init');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: InitResponse = await res.json();
        if (!cancelled && data.type === 'init') {
          setPostId(data.postId);
          setUsername(data.username);
        }
      } catch (err) {
        console.error('Failed to init', err);
      }
      try {
        const res = await fetch('/api/stats');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: StatsResponse = await res.json();
        if (!cancelled && data.type === 'stats') {
          const local = loadStats();
          if (local.played === 0 && data.gamesPlayed > 0) {
            const merged: LocalStats = {
              streak: data.streak,
              bestStreak: data.bestStreak,
              played: data.gamesPlayed,
              wins: data.gamesWon,
              lastDate: data.lastPlayedDate,
            };
            saveStats(merged);
            setStats(merged);
          }
        }
      } catch (err) {
        console.error('Failed to load stats', err);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const flash = useCallback((text: string) => {
    setMessage(text);
    if (msgTimer.current !== null) window.clearTimeout(msgTimer.current);
    msgTimer.current = window.setTimeout(() => setMessage(null), 1800);
    setShake(true);
    window.setTimeout(() => setShake(false), 500);
  }, []);

  const postStats = useCallback(async (body: StatsUpdateRequest) => {
    try {
      const res = await fetch('/api/stats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      // Server sync is a backup; local stats are already saved.
      console.error('Failed to sync stats', err);
    }
  }, []);

  const submitCurrent = useCallback(() => {
    if (game.status !== 'playing') return;
    if (current.length < WORD_LENGTH) {
      flash('Not enough letters');
      return;
    }
    const guess = current.toLowerCase();
    if (!isValidWord(guess)) {
      flash('Not in word list');
      return;
    }
    let next: GameState;
    try {
      next = submitGuess(game, guess);
    } catch {
      flash('Not in word list');
      return;
    }
    setGame(next);
    setCurrent('');
    if (next.status === 'playing') return;
    // Game finished: update local stats once, then sync to the server.
    const won = next.status === 'won';
    const streak = won
      ? isYesterday(stats.lastDate, next.date)
        ? stats.streak + 1
        : 1
      : 0;
    const updated: LocalStats = {
      streak,
      bestStreak: Math.max(stats.bestStreak, streak),
      played: stats.played + 1,
      wins: stats.wins + (won ? 1 : 0),
      lastDate: next.date,
    };
    setStats(updated);
    saveStats(updated);
    setReported(true);
    void postStats({ won, guesses: next.guesses.length, date: next.date });
  }, [game, current, stats, flash, postStats]);

  const handleKey = useCallback(
    (key: string) => {
      if (game.status !== 'playing') return;
      if (key === 'ENTER') {
        submitCurrent();
        return;
      }
      if (key === 'BACKSPACE') {
        setCurrent((c) => c.slice(0, -1));
        return;
      }
      if (/^[a-zA-Z]$/.test(key) && current.length < WORD_LENGTH) {
        setCurrent((c) => (c + key.toLowerCase()).slice(0, WORD_LENGTH));
      }
    },
    [game.status, current, submitCurrent]
  );

  // Physical keyboard support.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter') handleKey('ENTER');
      else if (e.key === 'Backspace') handleKey('BACKSPACE');
      else if (/^[a-zA-Z]$/.test(e.key)) handleKey(e.key.toUpperCase());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleKey]);

  // Best known status per letter, for keyboard colouring.
  const keyStatus = useMemo(() => {
    const map = new Map<string, LetterStatus>();
    for (const g of game.guesses) {
      for (let i = 0; i < g.guess.length; i++) {
        const ch = g.guess[i] ?? '';
        const s = g.statuses[i] ?? 'absent';
        const prev = map.get(ch);
        if (!ch) continue;
        if (!prev || KEY_RANK[s] > KEY_RANK[prev]) map.set(ch, s);
      }
    }
    return map;
  }, [game.guesses]);

  const shareText = useMemo(
    () =>
      game.status === 'playing' ? '' : formatShareResult(game, stats.streak),
    [game, stats.streak]
  );

  const share = useCallback(async () => {
    if (!shareText) return;
    if (!postId) {
      showToast('Still loading — try sharing again in a moment');
      return;
    }
    setShareState('sharing');
    try {
      const res = await fetch('/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postId, text: shareText }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setShareState('shared');
      showToast('Shared to the comments!');
    } catch (err) {
      console.error('Failed to share', err);
      setShareState('idle');
      try {
        await navigator.clipboard.writeText(shareText);
        showToast('Share failed — result copied to clipboard instead');
      } catch {
        showToast('Share failed — please try again');
      }
    }
  }, [shareText, postId]);

  const over = game.status !== 'playing';
  const winPct =
    stats.played > 0 ? Math.round((stats.wins / stats.played) * 100) : 0;

  const rows: {
    letters: string;
    statuses: (LetterStatus | null)[];
    isCurrent: boolean;
  }[] = [];
  for (let r = 0; r < MAX_GUESSES; r++) {
    const submitted = game.guesses[r];
    if (submitted) {
      rows.push({
        letters: submitted.guess,
        statuses: submitted.statuses,
        isCurrent: false,
      });
    } else if (r === game.guesses.length && !over) {
      rows.push({
        letters: current,
        statuses: [null, null, null, null, null],
        isCurrent: true,
      });
    } else {
      rows.push({
        letters: '',
        statuses: [null, null, null, null, null],
        isCurrent: false,
      });
    }
  }

  return (
    <div className="flex flex-col items-center h-full overflow-y-auto bg-white dark:bg-gray-900 text-gray-900 dark:text-white px-2">
      <div className="flex flex-col flex-1 min-h-0 w-full max-w-[400px]">
        <header className="flex items-center justify-between w-full py-2 border-b border-[#d3d6da] dark:border-[#3a3a3c]">
          <span className="text-xs font-bold text-gray-500 dark:text-gray-400 w-12">
            Day #{game.dayNumber}
          </span>
          <h1 className="text-lg sm:text-xl font-bold tracking-wide text-center">
            TEBAK KATA HARIAN
          </h1>
          <span className="text-xs text-gray-500 dark:text-gray-400 w-12 text-right">
            {username ? `u/${username}` : ''}
          </span>
        </header>
        <p className="text-center text-sm text-gray-600 dark:text-gray-300 mt-2">
          Guess the 5-letter word in 6 tries. A new word every day.
        </p>

        <details className="w-full text-sm text-gray-600 dark:text-gray-300 mt-1">
          <summary className="cursor-pointer text-center underline">
            How to play
          </summary>
          <ul className="list-disc pl-5 mt-1 space-y-0.5">
            <li>
              <span className="font-bold text-[#6aaa64]">Green</span> — right
              letter, right spot.
            </li>
            <li>
              <span className="font-bold text-[#c9b458]">Yellow</span> —
              letter is in the word, wrong spot.
            </li>
            <li>
              <span className="font-bold text-[#787c7e]">Grey</span> — letter
              is not in the word.
            </li>
            <li>Type with the on-screen keyboard or your physical keyboard.</li>
          </ul>
        </details>

        <div className="flex justify-center gap-6 text-center text-sm mt-3">
          <span>
            <strong>{stats.played}</strong>
            <br />
            Played
          </span>
          <span>
            <strong>{winPct}%</strong>
            <br />
            Win %
          </span>
          <span>
            <strong>{stats.streak}</strong>
            <br />
            Streak
          </span>
          <span>
            <strong>{stats.bestStreak}</strong>
            <br />
            Best
          </span>
        </div>

        <div
          className={`tkh-grid grid grid-rows-6 gap-1.5 my-4 justify-center min-h-0 ${
            shake ? 'tkh-shake' : ''
          }`}
          role="grid"
          aria-label="Guesses"
        >
          {rows.map((row, r) => (
            <div key={r} className="flex gap-1.5" role="row">
              {Array.from({ length: WORD_LENGTH }, (_, i) => {
                const letter = row.letters[i] ?? '';
                const status = row.statuses[i];
                const kind: LetterStatus | 'empty' | 'typing' = status
                  ? status
                  : letter
                    ? 'typing'
                    : 'empty';
                const isLastTyped =
                  row.isCurrent && i === row.letters.length - 1;
                return (
                  <div
                    key={i}
                    role="gridcell"
                    aria-label={letter ? `${letter}, ${kind}` : 'empty'}
                    className={`tkh-tile flex items-center justify-center w-12 h-12 sm:w-14 sm:h-14 border-2 text-2xl font-bold uppercase ${TILE_BG[kind]} ${
                      isLastTyped ? 'tkh-pop' : ''
                    }`}
                  >
                    {letter}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <div className="h-6 text-center text-sm font-bold" aria-live="polite">
          {message ? <span role="alert">{message}</span> : null}
        </div>

        {over && (
          <section className="tkh-result w-full rounded-lg border border-[#d3d6da] dark:border-[#3a3a3c] bg-[#f6f7f8] dark:bg-gray-800 p-4 mb-4 text-center">
            <h2 className="text-lg font-bold">
              {game.status === 'won'
                ? `You got it in ${game.guesses.length}/6!`
                : 'Out of guesses!'}
            </h2>
            <p className="mt-1">
              The word was{' '}
              <strong className="uppercase tracking-widest">
                {game.answer}
              </strong>
            </p>
            <p className="mt-1">Streak: {stats.streak}</p>
            <pre className="tkh-share-pre whitespace-pre-wrap font-sans text-sm leading-relaxed mt-3">
              {shareText}
            </pre>
            <button
              className="mt-3 px-5 h-10 rounded-full bg-[#d93900] hover:bg-[#c23300] text-white font-bold cursor-pointer disabled:opacity-50"
              onClick={() => void share()}
              disabled={shareState !== 'idle'}
            >
              {shareState === 'shared'
                ? 'Shared ✓'
                : shareState === 'sharing'
                  ? 'Sharing…'
                  : 'Share result'}
            </button>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
              A new word arrives tomorrow.
            </p>
          </section>
        )}

        {/* The keyboard is only useful while playing; when the game is over
            it is disabled anyway, so hiding it frees space for the result
            card instead of pushing it (and the Share button) below the fold
            on short Desktop-preview viewports. */}
        {!over && (
          <div className="flex flex-col gap-1.5 w-full select-none mt-auto pb-4">
            {KEY_ROWS.map((row) => (
              <div key={row.join('')} className="flex gap-1.5 justify-center">
                {row.map((key) => {
                  const wide = key === 'ENTER' || key === 'BACKSPACE';
                  const status = keyStatus.get(key.toLowerCase());
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-label={
                        key === 'BACKSPACE'
                          ? 'Backspace'
                          : key === 'ENTER'
                            ? 'Enter'
                            : key
                      }
                      disabled={over}
                      onClick={() => handleKey(key)}
                      className={`tkh-key h-14 rounded font-bold cursor-pointer disabled:opacity-60 ${
                        wide
                          ? 'flex-[1.6] max-w-[4.25rem] text-[0.65rem]'
                          : 'flex-1 max-w-[2.75rem] text-sm'
                      } ${KEY_BG[status ?? 'unused']}`}
                      style={{ touchAction: 'manipulation' }}
                    >
                      {key === 'BACKSPACE' ? '⌫' : key}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
