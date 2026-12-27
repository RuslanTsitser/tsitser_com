const en = {
  cta: 'Tap the dot',
  field: 'Comments connected to each other',
  card: 'Selected comment',
  close: 'Close',
  comment: 'Leave a comment',
  name: 'Name (optional)',
  send: 'Send',
  note: 'Comments are public. TypeSafe AI checks them automatically.',
  pending: 'Waiting for review. Only you can see it for now.',
  asList: 'Show as list',
  asDots: 'Show as dots',
  language: 'Language',
  guest: 'Guest',
  published: 'Published.',
  sentForReview: 'Sent for review.',
  loadFailed: 'Could not load the page. Reload it to try again.',
  // Error codes returned by /api/dots.
  empty: 'Write something first.',
  too_long: 'Up to 280 characters, please.',
  gone: 'This comment is no longer here.',
  too_many: 'Too many comments. Try again later.',
  rejected: "This comment can't be published here.",
  failed: 'Could not save the comment. Try again.',
  offline: 'No connection. Try again.',
};

export type Strings = typeof en;

const ru: Strings = {
  cta: 'Нажми на точку',
  field: 'Комментарии, связанные друг с другом',
  card: 'Выбранный комментарий',
  close: 'Закрыть',
  comment: 'Оставь комментарий',
  name: 'Имя (по желанию)',
  send: 'Отправить',
  note: 'Комментарии видны всем. Их автоматически проверяет TypeSafe AI.',
  pending: 'На проверке. Пока его видишь только ты.',
  asList: 'Показать списком',
  asDots: 'Показать точками',
  language: 'Язык',
  guest: 'Гость',
  published: 'Опубликовано.',
  sentForReview: 'Отправлено на проверку.',
  loadFailed: 'Не удалось загрузить страницу. Обнови её, чтобы попробовать ещё раз.',
  empty: 'Сначала напиши что-нибудь.',
  too_long: 'Не больше 280 символов.',
  gone: 'Этого комментария больше нет.',
  too_many: 'Слишком много комментариев. Попробуй позже.',
  rejected: 'Такой комментарий здесь нельзя опубликовать.',
  failed: 'Не удалось сохранить комментарий. Попробуй ещё раз.',
  offline: 'Нет связи. Попробуй ещё раз.',
};

const pt: Strings = {
  cta: 'Toque no ponto',
  field: 'Comentários ligados uns aos outros',
  card: 'Comentário selecionado',
  close: 'Fechar',
  comment: 'Deixe um comentário',
  name: 'Nome (opcional)',
  send: 'Enviar',
  note: 'Os comentários são públicos. A TypeSafe AI faz a verificação automática.',
  pending: 'Em análise. Por enquanto, só você vê.',
  asList: 'Ver como lista',
  asDots: 'Ver como pontos',
  language: 'Idioma',
  guest: 'Visitante',
  published: 'Publicado.',
  sentForReview: 'Enviado para análise.',
  loadFailed: 'Não foi possível carregar a página. Recarregue para tentar de novo.',
  empty: 'Escreva alguma coisa primeiro.',
  too_long: 'No máximo 280 caracteres.',
  gone: 'Este comentário não está mais aqui.',
  too_many: 'Comentários demais. Tente mais tarde.',
  rejected: 'Este comentário não pode ser publicado aqui.',
  failed: 'Não foi possível salvar o comentário. Tente de novo.',
  offline: 'Sem conexão. Tente de novo.',
};

const all = { en, ru, pt };
export type Lang = keyof typeof all;

const KEY = 'lang';
const isLang = (value: string | null): value is Lang => value !== null && Object.hasOwn(all, value);

/** The browser language says what a person reads; the country behind an IP does not. */
function detect(): Lang {
  const chosen = localStorage.getItem(KEY);
  if (isLang(chosen)) return chosen;
  return navigator.languages.map((tag) => tag.slice(0, 2).toLowerCase()).find(isLang) ?? 'en';
}

export const lang = detect();
export const t = all[lang];

export const errorText = (code: unknown) =>
  typeof code === 'string' && Object.hasOwn(t, code) ? t[code as keyof Strings] : t.failed;

/** Fills the static markup: data-t sets the text, data-t-<attribute> sets that attribute. */
export function translatePage() {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) {
    el.textContent = t[el.dataset.t as keyof Strings];
  }
  for (const attribute of ['placeholder', 'aria-label']) {
    for (const el of document.querySelectorAll(`[data-t-${attribute}]`)) {
      el.setAttribute(attribute, t[el.getAttribute(`data-t-${attribute}`) as keyof Strings]);
    }
  }
  const select = document.getElementById('lang') as HTMLSelectElement;
  select.value = lang;
  select.addEventListener('change', () => {
    localStorage.setItem(KEY, select.value);
    location.reload();
  });
}
