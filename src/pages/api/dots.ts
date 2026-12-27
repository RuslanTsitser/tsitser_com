import { createHmac } from 'node:crypto';
import type { APIRoute } from 'astro';
import { getSecret } from 'astro:env/server';
import { findPublished, insertDot, listDots, recentCount } from '../../server/db';
import { moderate } from '../../server/moderation';
import { notifyReview } from '../../server/telegram';

export const prerender = false;

const MAX_TEXT = 280;
const MAX_AUTHOR = 40;
const PER_MINUTE = 4;
const PER_DAY = 40;

/** Errors are codes: the page shows them in the visitor's language. */
const reply = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });

function requireSecret(name: string) {
  const value = getSecret(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** The day is part of the hash, so a visitor cannot be recognised on another day. */
function hashIp(ip: string) {
  const day = new Date().toISOString().slice(0, 10);
  return createHmac('sha256', requireSecret('IP_HASH_SECRET')).update(`${day}:${ip}`).digest('hex');
}

const clean = (value: unknown) =>
  typeof value === 'string'
    ? value.normalize('NFC').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b\u202a-\u202e\u2066-\u2069]/g, '').trim()
    : '';

export const GET: APIRoute = async () => {
  try {
    return reply(200, await listDots(), {
      'Cache-Control': 'public, max-age=0, s-maxage=10, stale-while-revalidate=60',
    });
  } catch (error) {
    console.error('Could not load comments', error);
    return reply(503, { error: 'failed' });
  }
};

export const POST: APIRoute = async ({ request, clientAddress }) => {
  // Browsers send JSON across origins only after a preflight, which this route does not allow.
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return reply(415, { error: 'failed' });
  }

  let body: Record<string, unknown>;
  try {
    body = Object(await request.json());
  } catch (error) {
    console.warn('Rejected malformed JSON', error);
    return reply(400, { error: 'failed' });
  }

  const parentId = clean(body.parentId);
  const text = clean(body.text);
  const author = clean(body.author) || 'Guest';
  if (!text) return reply(400, { error: 'empty' });
  if (text.length > MAX_TEXT || author.length > MAX_AUTHOR) {
    return reply(400, { error: 'too_long' });
  }

  try {
    const ipHash = hashIp(clientAddress);
    const [parent, recent] = await Promise.all([findPublished(parentId), recentCount(ipHash)]);
    if (!parent) return reply(404, { error: 'gone' });
    if (recent.minute >= PER_MINUTE || recent.day >= PER_DAY) {
      return reply(429, { error: 'too_many' });
    }

    const verdict = await moderate(
      { text, author, replyTo: parent.text },
      requireSecret('TYPESAFE_API_KEY'),
    );
    const dot = await insertDot({ parentId, text, author, ipHash, ...verdict });
    if (verdict.status === 'review') {
      await notifyReview(
        { id: dot.id, text, author, replyTo: parent.text, scores: verdict.scores },
        getSecret('TELEGRAM_BOT_TOKEN'),
        getSecret('TELEGRAM_CHAT_ID'),
      );
    }
    if (verdict.status === 'rejected') {
      return reply(422, { error: 'rejected' });
    }
    return reply(201, { ...dot, pending: verdict.status === 'review' });
  } catch (error) {
    console.error('Could not save a comment', error);
    return reply(503, { error: 'failed' });
  }
};
