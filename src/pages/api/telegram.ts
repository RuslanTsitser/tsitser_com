import { createHash, timingSafeEqual } from 'node:crypto';
import type { APIRoute } from 'astro';
import { getSecret } from 'astro:env/server';
import { setStatus } from '../../server/db';
import { parseDecision, showDecision, showProblem, type ButtonPress } from '../../server/telegram';

export const prerender = false;

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Telegram calls this when a button under a notification is pressed. */
export const POST: APIRoute = async ({ request }) => {
  const token = getSecret('TELEGRAM_BOT_TOKEN');
  const chatId = getSecret('TELEGRAM_CHAT_ID');
  const secret = getSecret('TELEGRAM_WEBHOOK_SECRET');
  if (!token || !chatId || !secret) {
    console.error('Telegram buttons are not configured');
    return new Response(null, { status: 503 });
  }
  const given = request.headers.get('x-telegram-bot-api-secret-token') ?? '';
  if (!timingSafeEqual(digest(given), digest(secret))) return new Response(null, { status: 401 });

  let press: ButtonPress | undefined;
  try {
    press = (await request.json())?.callback_query;
  } catch (error) {
    console.warn('Rejected malformed Telegram update', error);
    return new Response(null, { status: 400 });
  }
  // Anyone can write to the bot, so only the owner's presses count. 200 stops Telegram from retrying.
  const decision = parseDecision(press?.data);
  if (!press || !decision || String(press.from?.id) !== chatId) return new Response(null);

  try {
    if (await setStatus(decision.id, decision.status)) {
      await showDecision(press, decision.status, decision.id, token);
    } else {
      await showProblem(press, 'Этого комментария больше нет.', token);
    }
  } catch (error) {
    console.error('Could not change the status of comment', decision.id, error);
    await showProblem(press, 'Не получилось. Нажми ещё раз.', token);
  }
  return new Response(null);
};
