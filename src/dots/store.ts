import { errorText, lang, t } from './i18n';
import type { Dot, PublishedDot } from './types';

const KEY = 'my-dots';
const KEEP_MS = 14 * 24 * 60 * 60 * 1000;

/** Comments sent from this browser: the public list does not show them until they are published. */
function readMine(): Dot[] {
  const raw = localStorage.getItem(KEY);
  if (!raw) return [];
  try {
    const dots = JSON.parse(raw) as Dot[];
    return dots.filter((dot) => Date.now() - Date.parse(dot.createdAt ?? '') < KEEP_MS);
  } catch (error) {
    console.error('Saved comments are corrupted and were ignored', error);
    return [];
  }
}

function localize({ translations, ...dot }: PublishedDot): Dot {
  if (!dot.owner) return { ...dot, author: t.guest };
  const own = translations?.[lang];
  if (!own) return dot;
  return {
    ...dot,
    text: own.text,
    author: own.author ?? dot.author,
    link: dot.link && { ...dot.link, label: own.linkLabel ?? dot.link.label },
  };
}

export const store = {
  async load(): Promise<Dot[]> {
    const response = await fetch('/api/dots');
    if (!response.ok) throw new Error(`Comments request failed: ${response.status}`);
    const published = ((await response.json()) as PublishedDot[]).map(localize);
    const ids = new Set(published.map((dot) => dot.id));

    // Published ones come from the server from now on, unless the cached list is still behind.
    const mine = readMine().filter((dot) => {
      if (ids.has(dot.id)) return false;
      return dot.pending || Date.now() - Date.parse(dot.createdAt ?? '') < 2 * 60 * 1000;
    });
    localStorage.setItem(KEY, JSON.stringify(mine));

    const reachable: Dot[] = [];
    for (const dot of mine) {
      if (!dot.parentId || !ids.has(dot.parentId)) continue;
      ids.add(dot.id);
      reachable.push(dot);
    }
    return [...published, ...reachable];
  },

  /** Throws an Error whose message can be shown to the visitor. */
  async add(input: { parentId: string; text: string }): Promise<Dot> {
    let response: Response;
    try {
      response = await fetch('/api/dots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
    } catch (cause) {
      throw new Error(t.offline, { cause });
    }
    const body = await response.json();
    if (!response.ok) throw new Error(errorText(body.error));
    const dot = localize(body as PublishedDot);
    localStorage.setItem(KEY, JSON.stringify([...readMine(), dot]));
    return dot;
  },
};
