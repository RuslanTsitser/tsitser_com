export interface Dot {
  id: string;
  parentId: string | null;
  text: string;
  author: string;
  createdAt?: string;
  /** Written by Ruslan, not by a visitor. */
  owner?: boolean;
  link?: { href: string; label: string };
  /** Waiting for review: only its author sees it, in the browser it was sent from. */
  pending?: boolean;
}

export interface PublishedDot extends Dot {
  /** Only Ruslan's dots have these; visitors' comments stay in the language they were written in. */
  translations?: Record<string, { text: string; author?: string; linkLabel?: string }>;
}
