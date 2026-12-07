# Devpost Submission Draft — Tebak Kata Harian

> **Status: DRAFT — do not submit from this file alone.** This document is the copy and plan for the Reddit Game of the Day submission on Devpost. Deadline: **Tuesday, 9 December 2026, 09:00 WIB**. Target: submit on **Monday evening, 8 December 2026**. Nothing in this file has been submitted anywhere; the Devpost entry, demo post, and demo video still need to be created by the coordinator (see §7).

---

## (a) Project title

**Tebak Kata Harian — Daily 5-Letter Word Puzzle**

---

## (b) Project description

**Tebak Kata Harian** is a daily 5-letter word puzzle that lives entirely inside Reddit. Every day, every player gets the same word — day #1 is 7 December 2026 — and has six guesses to find it, with green, yellow, and grey tiles showing exactly how close each guess was. It is the five-minute ritual players already love from Wordle, rebuilt as a native Reddit game: no separate app to install, no account to create, no payment, just open the post and play.

What makes it a Reddit game, not just a Wordle clone on Reddit, is the sharing. When a game ends, one tap posts your result as an emoji grid in the post's comments — `Tebak Kata Harian #2  4/6`, rows of 🟩🟨⬜, and your current streak — so the whole thread becomes a daily scoreboard where players compare results without spoiling the word. Wins, games played, and streaks are kept in localStorage on each device, with a finished game also reported to the server as a backup; the server copy is adopted only on a device with no local history yet, so stats are not continuously synced between devices.

To play, open the daily post, tap to expand the game, and guess a 5-letter English word using the on-screen keyboard or your physical keyboard. Each guess is scored instantly, the keyboard updates to show what you have learned, and after six guesses — win or lose — you can share your grid to the comments and come back tomorrow for a new word. The interface is in English, mobile-first, and loads fast from a lightweight splash card in the feed.

---

## (c) How it was built

**Tech stack:** Devvit (web) + React 19 + Tailwind CSS 4 + Vite on the frontend; a Hono server on Node.js (Devvit serverless) with a plain REST API over `fetch` (no tRPC); Redis for per-user stats; TypeScript throughout.

**How it works:**

- **Deterministic daily word** — `src/shared/logic.ts` derives the day's word from the calendar date (`EPOCH_DATE = "2026-12-07"`, day #1), hashing the date into the answer list in `src/shared/words.ts`. No daily content updates are needed: 7 Dec = `bends`, 8 Dec = `adult`, 9 Dec = `shock`. The same code runs on client and server from `src/shared/`.
- **Game rules** — 5 letters, 6 guesses, Wordle-standard tile scoring (`correct` / `present` / `absent`), guess validation against the word list, on-screen + physical keyboard input, all in `src/shared/logic.ts` and `src/client/game.tsx`.
- **Stats** — `src/server/core/stats.ts` stores one JSON blob per user in Redis (`tkh:stats:<userId>`: games played, wins, current streak, best streak, last played date), exposed via `GET/POST /api/stats` in `src/server/routes/api.ts`. The client treats the server as a sync/backup and keeps local state usable if the server is unreachable.
- **Sharing** — `formatShareResult` in `src/shared/logic.ts` builds the emoji-grid text (`Tebak Kata Harian #N  X/6` + 🟩🟨⬜ rows + `🔥 Streak: N`); `POST /api/share` posts it as a comment on the game post.
- **Fast feed experience** — two entry points in `devvit.json`: a lightweight `splash.html` inline view shown in the feed, and the full `game.html` expanded view. Heavy dependencies live only in the game view.
- **Post creation** — a moderator menu item ("Create a new post", `src/server/routes/menu.ts` + `src/server/core/post.ts`) creates the daily post with the title "Tebak Kata Harian — Daily 5-Letter Word Puzzle".

**Workflow:** built from the Devvit React starter (`npm create devvit@latest --template=react`), developed with `npm run dev` (`devvit playtest`) for live testing on Reddit, and verified with `npm run test:types`, `npm run lint`, `npm run test:unit`, and `npm run build` (see README for the command list).

---

## (d) App listing copy (Devvit app listing)

**App name:** Tebak Kata Harian

**Short description (for the listing):**
A daily 5-letter word puzzle for your subreddit. Everyone gets the same word each day, six guesses to find it, and one-tap emoji-grid sharing to the comments. Free to play, no account needed.

**Long description (for the listing):**
Tebak Kata Harian is a daily word game for Reddit. Each day brings one 5-letter word, shared by every player. Guess in six tries with Wordle-style green, yellow, and grey tiles, track your win streak across days, and share your emoji-grid result to the post's comments to compare with your community — without spoiling the answer. Mobile-first, fast to load, and free: just install the app, create a post, and play.

**Listing notes for the coordinator:**

- App name in `devvit.json` is `tebak-kata-harian`; the display name above is the human-facing listing name.
- No icon/asset file ships in the repo (the template's `public/snoo.png` was unreferenced by any code or config and was removed). Upload a listing icon in the Devvit listing form before publishing; add screenshots of the grid, keyboard, and result card to the listing if the listing form asks for them (none are prepared yet — see §7).
- Menu item text (already in `devvit.json`): label "Create a new post", description "Play today's 5-letter word puzzle".

---

## (e) Demo post plan — two options

The submission needs a live demo: a real Reddit post running the game that judges can open and play. Two ways to produce it. **Do not create any subreddit or post until the coordinator picks an option and runs the steps.**

### Option A — Small public subreddit (< 200 members)

1. Create a new public subreddit for the demo (or reuse an existing small public subreddit the team moderates, if one is available and has under 200 members).
2. Install the Tebak Kata Harian app into that subreddit from the Devvit developer portal / CLI (`devvit install` flow, or the app's install page after upload).
3. As a moderator, use the subreddit menu **"Create a new post"** to create the daily game post (title: "Tebak Kata Harian — Daily 5-Letter Word Puzzle").
4. Open the post, play a full game in the expanded view, and tap **Share** so the emoji-grid comment appears — this proves the share flow works live.
5. Verify from a logged-out / second-account view that the post, splash card, and game all load for a regular visitor.
6. Copy the post URL and paste it into the Devpost submission as the demo link.

**Pros:** a stable, public URL judges can open any time; the post persists after the playtest session ends; the team controls moderation and can pin the post. **Cons:** requires creating (or borrowing) a subreddit and installing the app there; a brand-new subreddit has no audience, so the comments will only show the team's own test plays.

### Option B — devvit-dev-bot (Devvit playtest subreddit)

1. Run `npm run login` (first time only), then `npm run dev` (`devvit playtest`).
2. Follow the CLI output to open the playtest subreddit created for this app (the Devvit dev/playtest subreddit associated with the playtest session).
3. In that subreddit, use the moderator menu **"Create a new post"** to create the game post.
4. Play a full game and tap **Share** so the emoji-grid comment appears.
5. Copy the post URL into the Devpost submission as the demo link.

**Pros:** fastest to set up — no subreddit to create, the playtest flow makes the test subreddit for you; ideal for development and quick verification. **Cons:** the playtest subreddit is tied to the development session and is not a normal public community — the post may be hard for judges to reach, may not persist once the playtest session ends, and looks like a test environment rather than a real game post.

### Recommendation: Option A

**Use the small public subreddit (Option A) for the submitted demo link.** The deciding factor is durability and accessibility: judges open the demo link hours or days after submission, possibly after the playtest session is long over, and Option A is the only one that guarantees the post is still there, publicly readable, and playable without any developer session running. Option B remains the right tool for development and for a final pre-submission sanity check — run the playtest, confirm the game and Share flow work, then reproduce the same post in the public demo subreddit and submit that URL.

**Caveat (verify at execution time):** confirm the chosen subreddit is public, the app installs cleanly there, and the demo post is playable from a non-moderator account before pasting the link into Devpost. If the app is still awaiting Devvit review/publishing at that point, use whichever option the review state allows and note it in the submission.

---

## (f) Demo video outline — under 1 minute

**Format:** screen recording of the live game post (phone-sized viewport, since the game is mobile-first), with short on-screen captions; no face cam, no voiceover required (a single calm narrator line per scene is enough if voice is added). Total target: **45–55 seconds**. Do not produce the video from this file — this is the shot list for whoever records it.

| # | Time | Scene (what is on screen) | Narration / caption |
| --- | --- | --- | --- |
| 1 | 0:00–0:06 | Reddit feed; the Tebak Kata Harian splash card; tap to open. | "A new word puzzle, every day, right inside Reddit." |
| 2 | 0:06–0:18 | The 6×5 grid and on-screen keyboard. First guess typed and submitted; tiles flip green/yellow/grey. | "Six guesses. Green means right letter, right place." |
| 3 | 0:18–0:32 | Second and third guesses; keyboard letters update; the word is solved (all green row). | "Narrow it down — and solve it in three." |
| 4 | 0:32–0:42 | Result card appears (e.g. `3/6`, streak). Tap **Share**. | "One tap shares your score — without spoiling the word." |
| 5 | 0:42–0:50 | The comments: the emoji-grid comment is posted (`Tebak Kata Harian #2  3/6` + 🟩🟨⬜ rows + `🔥 Streak: N`). | "Compare with everyone playing today." |
| 6 | 0:50–0:55 | End card: app name + "Free to play — a new word every day." | "Tebak Kata Harian. A new word every day." |

**Recording notes:**

- Record on the demo post from §5 (Option A) so the video and the demo link show the same game.
- Play on the 8 December word (`adult`, day #2) if recording on 8 Dec, so the day number in the video matches the submission day; if recording on 7 Dec, use day #1 (`bends`). State the day number on screen if the date is ambiguous.
- Keep the word itself visible only as the solved green row — do not add a caption that spoils it before the solve.
- Export vertical or square, under 1 minute, with readable text at phone size.

---

## §7 — Submission checklist (what is still missing)

Copy this into the Devpost form when submitting. Items marked **[done]** are ready in this repo; **[todo]** needs the coordinator.

- [x] **Project title, description, "how it was built", app listing copy** — drafted above (§a–d).
- [x] **README** — rewritten for this game in `README.md` (game, how to play, dev commands, file structure, submission checklist).
- [x] **LICENSE** — already present from the template (`LICENSE`, BSD-3-Clause).
- [ ] **[todo] Live demo post + URL** — subreddit demo: **r/tebak_kata_harian_dev** (jalur B; Opsi A tertutup — karma akun 1 < ~50 untuk buat subreddit; devvit-dev-bot v0.0.6 SUDAH terpasang di subreddit ini, jadi juri bisa masuk walau subreddit tetap privat — sesuai Official Rules). App v0.0.2 SUDAH ter-install di sana. Yang tersisa (browser PC): buat post lewat menu "Create a new post", main + Share, catat URL post di sini: `______________________`.
- [x] **[done — file siap, upload menunggu browser] Demo video (< 1 min)** — file `demo-paket/video/tebak-kata-harian-demo.mp4`: 50,0 detik, 720×1280, h264, sudah QC. Yang tersisa: upload ke YouTube (Unlisted/Public) lewat browser, catat URL di sini: `______________________`.
- [~] **[sebagian] Screenshots** — siap: `demo-paket/screenshots/01-splash.png`, `02-game-fresh.png`, `03-game-mid.png`, `04-game-win-result.png`, `06-result-card.png`. MASIH MOCKUP: `05-komentar-mockup.png` — ganti dengan tangkapan komentar asli dari post demo setelah main + Share.
- [x] **[done 7 Des ~11:20 WIB] Code verification** — `npm run build`, `npm run test:types`, `npm run lint`, `npm run test:unit` (69/69 lolos) semua hijau; playtest end-to-end sudah terverifikasi 7 Des ~00:18 WIB (menang BENDS 3/6, stats tersimpan, Share posting grid ke komentar).
- [x] **[done 7 Des ~11:20 WIB] App upload state** — app **TIDAK di-publish** (aturan kontes eksplisit: "do not submit your app for publishing… upload and playtest"). Yang dilakukan: `npm run deploy` → upload v0.0.2, listing: `https://developers.reddit.com/apps/tebak-kata-harian`, ter-install v0.0.2 di r/tebak_kata_harian_dev.
- [x] **[done 7 Des ~11:24 WIB] Public repo** — `https://github.com/Arif201501/tebak-kata-harian` (publik, 1 commit; riwayat template di-squash, file workflow CI tidak ikut karena token gh tanpa scope `workflow`).
- [ ] **[todo — butuh browser] Devpost entry itself** — buat entri di https://redditgameofday2026.devpost.com/ (login akun Devpost bos), paste §a–c, tambah link demo + video + screenshot + repo, submit sebelum **Sel 9 Des 2026, 09:00 WIB** (target: malam 7–8 Des).

**Repo / source for the submission:** the project directory `~/workspace/contests/reddit-game-of-the-day/tebak-kata-harian/` (Git repo present; push to a public GitHub repo first if Devpost asks for a repository URL — no remote is recorded in this draft).
