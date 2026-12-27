import type { Status } from './moderation';

type Decision = Exclude<Status, 'review'>;

const HEADINGS: Record<Status, string> = {
  review: '⏳ Комментарий ждёт проверки',
  published: '✅ Опубликован',
  rejected: '🚫 Отклонён',
};

const button = (decision: Decision, id: string) => ({
  text: decision === 'published' ? 'Опубликовать' : 'Отклонить',
  callback_data: `${decision}:${id}`,
});

/** Never throws: Telegram being down must not fail the request that called it. */
async function call(token: string, method: string, body: object) {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) console.error('Telegram', method, 'answered', response.status);
  } catch (error) {
    // Only the name: the full error could contain the URL with the bot token.
    console.error('Telegram', method, 'failed', (error as Error).name);
  }
}

export interface ReviewNotice {
  id: string;
  text: string;
  author: string;
  replyTo: string;
  scores: Record<string, number> | null;
}

export async function notifyReview(notice: ReviewNotice, token?: string, chatId?: string) {
  if (!token || !chatId) {
    console.warn('Telegram is not configured, no notification sent for comment', notice.id);
    return;
  }
  const scores = notice.scores
    ? Object.entries(notice.scores).map(([name, value]) => `${name} ${value.toFixed(2)}`).join(', ')
    : 'Jev не ответил';
  // No parse_mode: visitors' text must stay plain text.
  await call(token, 'sendMessage', {
    chat_id: chatId,
    text: `${HEADINGS.review}\n\n${notice.author}: ${notice.text}\n\nВ ответ на: ${notice.replyTo}\nОценки: ${scores}`,
    link_preview_options: { is_disabled: true },
    reply_markup: {
      inline_keyboard: [[button('published', notice.id), button('rejected', notice.id)]],
    },
  });
}

export interface ButtonPress {
  id: string;
  from: { id: number };
  data?: string;
  message?: { message_id: number; chat: { id: number }; text?: string };
}

export function parseDecision(data = ''): { status: Decision; id: string } | undefined {
  const match = /^(published|rejected):([\w-]{1,50})$/.exec(data);
  return match ? { status: match[1] as Decision, id: match[2] } : undefined;
}

/** Shows the result in the message and leaves the opposite button, to change the decision later. */
export async function showDecision(press: ButtonPress, status: Decision, id: string, token: string) {
  const answer = call(token, 'answerCallbackQuery', {
    callback_query_id: press.id,
    text: HEADINGS[status],
  });
  const { message } = press;
  if (!message?.text) return answer;
  const rest = message.text.split('\n').slice(1).join('\n');
  await Promise.all([
    answer,
    call(token, 'editMessageText', {
      chat_id: message.chat.id,
      message_id: message.message_id,
      text: `${HEADINGS[status]}\n${rest}`,
      link_preview_options: { is_disabled: true },
      reply_markup: {
        inline_keyboard: [[button(status === 'published' ? 'rejected' : 'published', id)]],
      },
    }),
  ]);
}

export const showProblem = (press: ButtonPress, text: string, token: string) =>
  call(token, 'answerCallbackQuery', { callback_query_id: press.id, text, show_alert: true });
