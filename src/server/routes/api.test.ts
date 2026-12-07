// Harness tests for the real server routes (src/server/routes/api.ts).
// Run: npm run test:unit
//
// The Hono router is driven directly with `api.request()`, inside the
// Devvit SDK's own `runWithContext` ("for testing") carrying a fake
// request context, so the handlers run exactly as they do in production —
// including their input validation and their 401/400/500 responses.
//
// Boundary, stated honestly: Redis and the Reddit client only exist inside
// the Devvit runtime. Outside it they throw immediately ("Devvit config is
// not available"), so the success paths that touch them (GET /stats returning
// stored stats, POST /stats persisting a game, POST /share posting the
// comment, GET /init reading the counter) cannot run in this harness.
// Those paths assert the handlers fail closed with a JSON 500 instead of
// crashing, and are verified end-to-end by playtest (`npm run dev`).
// The pure logic behind them is covered by src/server/core/stats.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Context } from "@devvit/web/server";
import { runWithContext } from "@devvit/web/server";
import { api } from "./api.ts";

const makeContext = (overrides: Partial<Context> = {}): Context => ({
  subredditId: "t5_test",
  subredditName: "test",
  userId: "t2_testuser",
  appName: "tebak-kata-harian",
  appSlug: "tebak-kata-harian",
  appVersion: "0.0.0",
  loid: undefined,
  postId: "t3_testpost",
  commentId: undefined,
  postData: undefined,
  snoovatar: undefined,
  username: "testuser",
  metadata: {},
  ...overrides,
});

/** One request through the real router, under a fake Devvit context. */
const call = (
  ctx: Context,
  path: string,
  init?: RequestInit,
): Promise<Response> =>
  runWithContext(ctx, async () => api.request(path, init));

const postJson = (ctx: Context, path: string, body: unknown): Promise<Response> =>
  call(ctx, path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

type ErrorBody = { status: string; message: string };

const expectError = async (res: Response, status: number, messagePart: string) => {
  assert.equal(res.status, status, `expected HTTP ${status}, got ${res.status}`);
  const body = (await res.json()) as ErrorBody;
  assert.equal(body.status, "error");
  assert.ok(
    body.message.includes(messagePart),
    `message "${body.message}" should include "${messagePart}"`,
  );
};

// ---------------------------------------------------------------------------
// /init
// ---------------------------------------------------------------------------

test("GET /init: missing postId in context -> 400", async () => {
  const res = await call(makeContext({ postId: undefined }), "/init");
  await expectError(res, 400, "postId is required");
});

// ---------------------------------------------------------------------------
// GET /stats
// ---------------------------------------------------------------------------

test("GET /stats: no userId -> 401", async () => {
  const res = await call(makeContext({ userId: undefined }), "/stats");
  await expectError(res, 401, "Login required");
});

test("GET /stats: logged in but no Devvit Redis -> fails closed with JSON 500", async () => {
  const res = await call(makeContext(), "/stats");
  await expectError(res, 500, "Failed to load stats");
});

// ---------------------------------------------------------------------------
// POST /stats — input validation (runs before any Redis access)
// ---------------------------------------------------------------------------

test("POST /stats: no userId -> 401", async () => {
  const res = await postJson(makeContext({ userId: undefined }), "/stats", {
    won: true,
    guesses: 3,
    date: "2026-12-07",
  });
  await expectError(res, 401, "Login required");
});

test("POST /stats: malformed JSON body -> 400", async () => {
  const res = await postJson(makeContext(), "/stats", "{not json");
  await expectError(res, 400, "Invalid JSON body");
});

test("POST /stats: null body -> 400", async () => {
  const res = await postJson(makeContext(), "/stats", null);
  await expectError(res, 400, "Invalid JSON body");
});

test("POST /stats: won must be a boolean", async () => {
  for (const won of ["yes", 1, 0, null]) {
    const res = await postJson(makeContext(), "/stats", {
      won,
      guesses: 3,
      date: "2026-12-07",
    });
    await expectError(res, 400, "won must be a boolean");
  }
});

test("POST /stats: guesses must be a non-negative integer", async () => {
  for (const guesses of [-1, 1.5, "3", null]) {
    const res = await postJson(makeContext(), "/stats", {
      won: true,
      guesses,
      date: "2026-12-07",
    });
    await expectError(res, 400, "guesses must be a non-negative integer");
  }
});

test("POST /stats: date must be a valid YYYY-MM-DD date", async () => {
  for (const date of ["2026-02-30", "2026-13-01", "2026-12-7", "tomorrow", "", null, 20261207]) {
    const res = await postJson(makeContext(), "/stats", {
      won: true,
      guesses: 3,
      date,
    });
    await expectError(res, 400, "date must be a valid YYYY-MM-DD date");
  }
});

test("POST /stats: valid body but no Devvit Redis -> fails closed with JSON 500", async () => {
  const res = await postJson(makeContext(), "/stats", {
    won: true,
    guesses: 3,
    date: "2026-12-07",
  });
  await expectError(res, 500, "Failed to save stats");
});

// ---------------------------------------------------------------------------
// POST /share — input validation (runs before any Reddit access)
// ---------------------------------------------------------------------------

test("POST /share: no userId -> 401", async () => {
  const res = await postJson(makeContext({ userId: undefined }), "/share", {
    postId: "t3_testpost",
    text: "Tebak Kata Harian #1  3/6",
  });
  await expectError(res, 401, "Login required");
});

test("POST /share: malformed JSON body -> 400", async () => {
  const res = await postJson(makeContext(), "/share", "[oops");
  await expectError(res, 400, "Invalid JSON body");
});

test("POST /share: postId must be a valid t3_ id", async () => {
  for (const postId of ["abc", "t2_testuser", "t3_", "t3_foo bar", "", null, 123]) {
    const res = await postJson(makeContext(), "/share", {
      postId,
      text: "Tebak Kata Harian #1  3/6",
    });
    await expectError(res, 400, "postId must be a valid post id");
  }
});

test("POST /share: text must be a non-empty string", async () => {
  for (const text of ["", "   ", 123, null]) {
    const res = await postJson(makeContext(), "/share", {
      postId: "t3_testpost",
      text,
    });
    if (typeof text === "string") {
      await expectError(res, 400, "text must not be empty");
    } else {
      await expectError(res, 400, "text must be a string");
    }
  }
});

test("POST /share: text longer than 1000 chars -> 400", async () => {
  const res = await postJson(makeContext(), "/share", {
    postId: "t3_testpost",
    text: "x".repeat(1001),
  });
  await expectError(res, 400, "at most 1000 characters");
});

test("POST /share: valid body but no Devvit runtime -> fails closed with JSON 500", async () => {
  const res = await postJson(makeContext(), "/share", {
    postId: "t3_testpost",
    text: "Tebak Kata Harian #1  3/6\n\n🟩🟩🟩🟩🟩",
  });
  await expectError(res, 500, "Failed to post comment");
});
