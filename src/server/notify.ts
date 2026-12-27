const TABLE_URL = 'https://supabase.com/dashboard/project/pgnhlxukrzdpnysijspv/editor';

export interface ReviewNotice {
  id: string;
  text: string;
  author: string;
  replyTo: string;
  scores: Record<string, number> | null;
}

/** Never throws: the comment is already saved, so a failed notification must not fail the request. */
export async function notifyReview(notice: ReviewNotice, token?: string, chatId?: string) {
  if (!token || !chatId) {
    console.warn('Telegram is not configured, no notification sent for comment', notice.id);
    return;
  }
  const scores = notice.scores
    ? Object.entries(notice.scores).map(([name, value]) => `${name} ${value.toFixed(2)}`).join(', ')
    : 'Jev не ответил';
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // No parse_mode: visitors' text must stay plain text.
      body: JSON.stringify({
        chat_id: chatId,
        text: `Комментарий ждёт проверки\n\n${notice.author}: ${notice.text}\n\nВ ответ на: ${notice.replyTo}\nОценки: ${scores}\nid: ${notice.id}`,
        link_preview_options: { is_disabled: true },
        reply_markup: { inline_keyboard: [[{ text: 'Открыть Supabase', url: TABLE_URL }]] },
      }),
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) console.error('Telegram answered', response.status, 'for comment', notice.id);
  } catch (error) {
    // Only the name: the full error could contain the URL with the bot token.
    console.error('Telegram notification failed for comment', notice.id, (error as Error).name);
  }
}
