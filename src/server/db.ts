import { getSecret } from 'astro:env/server';
import postgres from 'postgres';
import type { PublishedDot } from '../dots/types';
import type { Verdict } from './moderation';

let client: postgres.Sql | undefined;

function db() {
  const url = getSecret('DATABASE_URL');
  if (!url) throw new Error('DATABASE_URL is not set');
  // The transaction pooler does not support prepared statements.
  client ??= postgres(url, { prepare: false, ssl: 'require', max: 3, idle_timeout: 20, connect_timeout: 10 });
  return client;
}

interface Row {
  id: string;
  parent_id: string | null;
  text: string;
  author: string;
  owner: boolean;
  link_href: string | null;
  link_label: string | null;
  translations: PublishedDot['translations'] | null;
  created_at: Date;
}

const toDot = (row: Row): PublishedDot => ({
  id: row.id,
  parentId: row.parent_id,
  text: row.text,
  author: row.author,
  owner: row.owner,
  createdAt: row.owner ? undefined : row.created_at.toISOString(),
  translations: row.translations ?? undefined,
  link: row.link_href && row.link_label ? { href: row.link_href, label: row.link_label } : undefined,
});

/** Hiding a dot hides everything below it, so the tree is walked from the root. */
export async function listDots(): Promise<PublishedDot[]> {
  const rows = await db()<Row[]>`
    with recursive visible as (
      select * from site.dots where parent_id is null and status = 'published'
      union all
      select d.* from site.dots d join visible v on d.parent_id = v.id where d.status = 'published'
    )
    select id, parent_id, text, author, owner, link_href, link_label, translations, created_at
    from visible order by created_at, id`;
  return rows.map(toDot);
}

export async function findPublished(id: string): Promise<{ text: string } | undefined> {
  const [row] = await db()<{ text: string }[]>`
    select text from site.dots where id = ${id} and status = 'published'`;
  return row;
}

export async function recentCount(ipHash: string): Promise<{ minute: number; day: number }> {
  const [row] = await db()<{ minute: number; day: number }[]>`
    select count(*) filter (where created_at > now() - interval '1 minute')::int as minute,
           count(*)::int as day
    from site.dots where ip_hash = ${ipHash} and created_at > now() - interval '1 day'`;
  return row;
}

export async function insertDot(
  input: { parentId: string; text: string; author: string; ipHash: string } & Verdict,
): Promise<PublishedDot> {
  const sql = db();
  const [row] = await sql<Row[]>`
    insert into site.dots (parent_id, text, author, ip_hash, status, scores)
    values (${input.parentId}, ${input.text}, ${input.author}, ${input.ipHash}, ${input.status},
            ${input.scores ? sql.json(input.scores) : null})
    returning id, parent_id, text, author, owner, link_href, link_label, translations, created_at`;
  return toDot(row);
}

/** Returns false when there is no such visitor comment. */
export async function setStatus(id: string, status: Verdict['status']): Promise<boolean> {
  const rows = await db()`
    update site.dots set status = ${status} where id = ${id} and not owner returning id`;
  return rows.length > 0;
}
