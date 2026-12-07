# Tebak Kata Harian — Daily 5-Letter Word Puzzle

A daily 5-letter word puzzle for Reddit, built with [Devvit](https://developers.reddit.com/). Every player gets the same word each day, has six guesses to find it, and can share their result as an emoji grid in the post's comments — no account, no payment, and no download needed to play.

> Built for the **Reddit Game of the Day** contest on Devpost (deadline: Tuesday, 9 December 2026, 09:00 WIB). Submission materials live in [`DEVPOST.md`](DEVPOST.md).

## The game

- **One word a day.** The daily word is deterministic from the calendar date: day #1 is 7 December 2026, and everyone playing on the same day gets the same word.
- **6 guesses, 5 letters.** Type a guess on the on-screen keyboard or your physical keyboard, then press Enter.
- **Wordle-standard colours.** After each guess, tiles turn green (🟩 right letter, right place), yellow (🟨 right letter, wrong place), or grey/white (⬜ letter not in the word). The keyboard updates to match.
- **Streaks and stats.** Wins, games played, current streak, and best streak are kept in localStorage on each device, and a finished game is also reported to the server (Hono + Redis) as a backup. The server copy is adopted only on a device with no local history yet (`local.played === 0`), so stats do not sync continuously between devices — local state is the primary source.
- **Share your result.** When the game ends, a result card appears with a Share button that posts your emoji grid as a comment on the post — without revealing the word:

  ```text
  Tebak Kata Harian #2  4/6

  ⬜⬜🟨⬜🟩
  🟨⬜⬜🟩⬜
  ⬜🟩🟩⬜🟩
  🟩🟩🟩🟩🟩

  🔥 Streak: 3
  ```

- **Fast and mobile-first.** The UI is in English, designed for phones first (max-width 400px), with a lightweight splash view in the feed so the post loads quickly and the full game opens on tap.

### Daily words (contest window)

| Day | Date | Word |
| --- | --- | --- |
| #1 | 7 Dec 2026 | bends |
| #2 | 8 Dec 2026 | adult |
| #3 | 9 Dec 2026 | shock |

The word list lives in `src/shared/words.ts`; the date-to-word mapping is in `src/shared/logic.ts` (`EPOCH_DATE = "2026-12-07"`).

### Word lists

- **ANSWERS (1,617 words)** — the daily-answer list, curated from common 5-letter English words. Unchanged since the original build; the daily words (7 Dec = `bends`, 8 Dec = `adult`, 9 Dec = `shock`) depend on it, so it is never edited.
- **VALID (14,996 words)** — every acceptable guess. Source: the canonical Wordle guess list, [tabatkins/wordle-list](https://github.com/tabatkins/wordle-list) (file `words`, sha256 `9df5dad1b44cf1b9e0fa7c3ebff94d69ff7efb59f8691ac88e74e1c7b3da121e`) — "a randomly-ordered list of all possible words that are potentially valid guesses in wordle, taken straight from the game's source code". A vendored copy lives in [`tools/tabatkins-wordle-words.txt`](tools/tabatkins-wordle-words.txt); regenerate with `python3 tools/expand_valid.py`. The list is the tabatkins list plus every ANSWERS word and one extra common word (`vetos`, missing from the canonical list), minus 24 words removed by the project's profanity blocklist. (The old locally-generated 3,013-word list rejected common words — playtest: `EBONY` was refused as "Not in word list" — so it was replaced by the complete canonical list.)

## How to play

1. Open the post — titled **"Tebak Kata Harian — Daily 5-Letter Word Puzzle"** — in a subreddit where the app is installed.
2. Tap the splash card to open the full game.
3. Guess a 5-letter English word and press Enter. Invalid words (not in the word list) are rejected.
4. Use the tile colours to narrow down the word. You have 6 guesses.
5. Win or lose, tap **Share** to post your emoji grid to the comments and compare with other players. Come back tomorrow for a new word.

## Tech stack

- **Frontend:** React 19 + Tailwind CSS 4 + Vite, running inside a Devvit web view.
- **Backend:** Node.js serverless (Devvit), Hono REST API (plain `fetch` calls from the client — no tRPC).
- **Storage:** Redis (per-user stats, key `tkh:stats:<userId>`).
- **Shared code:** `src/shared/` holds the game logic and word lists used by both client and server.
- **Language:** TypeScript throughout.

## Development

### Prerequisites

- Node.js **24 or later** (see `.nvmrc` — `24.18.0`; `package.json` requires `>=24.0.0`).
- A Reddit account connected to Reddit developers, and the Devvit CLI logged in (see below).

### Setup

```bash
npm install
```

### Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts a Devvit playtest session (`devvit playtest`) — develop live on Reddit. |
| `npm run build` | Builds the client and server projects (`vite build`). |
| `npm run deploy` | Type-checks, lints, then uploads a new version (`devvit upload`). |
| `npm run launch` | Deploys, then publishes the app for review (`devvit publish`). |
| `npm run login` | Logs the Devvit CLI into Reddit (`devvit login`). |
| `npm run lint` | Lints `src/**/*.{ts,tsx}` with ESLint. |
| `npm run test:types` | Type-checks the project (`tsc --build`). |
| `npm run test:unit` | Runs the unit tests in `src/**/*.test.ts` (69 tests: shared game logic, server stats logic, API route harness). |
| `npm run prettier` | Formats the codebase. |

### Playtest

1. Run `npm run login` once (first time only).
2. Run `npm run dev`.
3. Follow the CLI output to open the playtest subreddit on Reddit, create a post from the subreddit menu (**"Create a new post"**), and play the game in the post.

## Project structure

```text
devvit.json            # App config: post entrypoints, server entry, menu item
package.json           # Scripts and dependencies
vite.config.ts         # Vite + React + Tailwind + Devvit plugin
src/
  client/
    splash.html/.tsx   # Inline (feed) entry point — keep it light and fast
    game.html/.tsx     # Expanded-view entry point — the full game
    global.ts          # Client-side globals
    index.css          # Tailwind styles
  server/
    index.ts           # Hono app entry point
    core/post.ts       # Post creation (title, splash)
    core/stats.ts      # Per-user stats logic (Redis)
    core/stats.test.ts # Unit tests for the pure stats logic
    routes/api.ts      # /api/init, /api/stats, /api/share
    routes/api.test.ts # Harness tests for the API routes
    routes/menu.ts     # "Create a new post" menu action
    routes/triggers.ts # onAppInstall trigger
  shared/
    logic.ts           # Game rules, daily-word derivation, share formatting
    logic.test.ts      # Unit tests for the submitted game logic
    words.ts           # Answer + valid-guess word lists
    api.ts             # Client↔server API/stats/share contract
tools/                 # Per-project tsconfig files (client/server/shared/vite)
.github/workflows/ci.yaml  # CI: type-check, lint, unit tests, build
```

Key rules from `AGENTS.md`: use `navigateTo` from `@devvit/web/client` instead of `window.location`; use `showToast`/`showForm` instead of `window.alert`; keep heavy dependencies in `game.html`, not `splash.html`; and do not use blocks or `@devvit/public-api` code — this project is Devvit web only.

## Submitting

See [`DEVPOST.md`](DEVPOST.md) for the full Devpost submission draft: project description, "how it was built", app-listing copy, the demo-post plan (recommended: a small public subreddit), and the under-1-minute demo video outline.

Submission checklist (to be completed by the coordinator — none of these steps are done by this README):

- [ ] `npm run build`, `npm run test:types`, `npm run lint`, `npm run test:unit` all pass
- [ ] `npm run dev` playtest verified end-to-end (play, win/lose, stats, Share posts the emoji comment)
- [ ] Demo post created and its link recorded (see `DEVPOST.md` §5)
- [ ] Demo video recorded (< 1 minute) and uploaded (see `DEVPOST.md` §6)
- [ ] App uploaded/published via `npm run deploy` / `npm run launch` as required by the contest
- [ ] Devpost submission created with the copy in `DEVPOST.md`, plus screenshots and the demo link

## License

BSD-3-Clause — see [LICENSE](LICENSE). (Template license, copyright Reddit Inc. 2025.)
