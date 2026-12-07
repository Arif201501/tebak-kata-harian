import { Hono } from 'hono';
import { context, redis, reddit } from '@devvit/web/server';
import type { T3 } from '@devvit/web/shared';
import type {
  InitResponse,
  ShareRequest,
  ShareResponse,
  StatsResponse,
  StatsUpdateRequest,
} from '../../shared/api.ts';
import {
  getUserStats,
  isValidDateString,
  recordGame,
  toStatsResponse,
} from '../core/stats.ts';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export const api = new Hono();

api.get('/init', async (c) => {
  const { postId } = context;

  if (!postId) {
    console.error('API Init Error: postId not found in devvit context');
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: 'postId is required but missing from context',
      },
      400
    );
  }

  try {
    const [count, username] = await Promise.all([
      redis.get('count'),
      reddit.getCurrentUsername(),
    ]);

    return c.json<InitResponse>({
      type: 'init',
      postId: postId,
      count: count ? parseInt(count) : 0,
      username: username ?? 'anonymous',
    });
  } catch (error) {
    console.error(`API Init Error for post ${postId}:`, error);
    let errorMessage = 'Unknown error during initialization';
    if (error instanceof Error) {
      errorMessage = `Initialization failed: ${error.message}`;
    }
    return c.json<ErrorResponse>(
      { status: 'error', message: errorMessage },
      400
    );
  }
});

/** Max length for a shared result comment. */
const MAX_SHARE_TEXT_LENGTH = 1000;

const POST_ID_PATTERN = /^t3_[A-Za-z0-9]+$/;

/** Narrows an unknown value to a Reddit post id (t3_...) without casting. */
const isPostId = (value: unknown): value is T3 =>
  typeof value === 'string' && POST_ID_PATTERN.test(value);

api.get('/stats', async (c) => {
  const userId = context.userId;
  if (!userId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Login required to view stats' },
      401
    );
  }

  try {
    const stats = await getUserStats(userId);
    return c.json<StatsResponse>(toStatsResponse(stats));
  } catch (error) {
    console.error('API Stats Error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to load stats' },
      500
    );
  }
});

api.post('/stats', async (c) => {
  const userId = context.userId;
  if (!userId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Login required to save stats' },
      401
    );
  }

  let body: StatsUpdateRequest;
  try {
    body = await c.req.json<StatsUpdateRequest>();
  } catch {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Invalid JSON body' },
      400
    );
  }

  if (typeof body !== 'object' || body === null) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Invalid JSON body' },
      400
    );
  }

  if (typeof body.won !== 'boolean') {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'won must be a boolean' },
      400
    );
  }
  if (
    typeof body.guesses !== 'number' ||
    !Number.isInteger(body.guesses) ||
    body.guesses < 0
  ) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'guesses must be a non-negative integer' },
      400
    );
  }
  if (!isValidDateString(body.date)) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'date must be a valid YYYY-MM-DD date' },
      400
    );
  }

  try {
    const stats = await recordGame(userId, {
      won: body.won,
      date: body.date,
    });
    return c.json<StatsResponse>(toStatsResponse(stats));
  } catch (error) {
    console.error('API Stats Save Error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to save stats' },
      500
    );
  }
});

api.post('/share', async (c) => {
  const userId = context.userId;
  if (!userId) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Login required to share a result' },
      401
    );
  }

  let body: ShareRequest;
  try {
    body = await c.req.json<ShareRequest>();
  } catch {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Invalid JSON body' },
      400
    );
  }

  if (typeof body !== 'object' || body === null) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Invalid JSON body' },
      400
    );
  }

  if (!isPostId(body.postId)) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'postId must be a valid post id' },
      400
    );
  }
  if (typeof body.text !== 'string') {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'text must be a string' },
      400
    );
  }
  const text = body.text.trim();
  if (text.length === 0) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'text must not be empty' },
      400
    );
  }
  if (text.length > MAX_SHARE_TEXT_LENGTH) {
    return c.json<ErrorResponse>(
      {
        status: 'error',
        message: `text must be at most ${MAX_SHARE_TEXT_LENGTH} characters`,
      },
      400
    );
  }

  try {
    // Posted from the app account, never as the user.
    const comment = await reddit.submitComment({
      id: body.postId,
      text,
      runAs: 'APP',
    });
    return c.json<ShareResponse>({
      type: 'share',
      ok: true,
      commentId: comment.id,
    });
  } catch (error) {
    console.error('API Share Error:', error);
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Failed to post comment' },
      500
    );
  }
});
