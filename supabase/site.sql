-- Comments for tsitser.com. Lives in the dog_grummy project in its own schema,
-- which is not exposed through the Data API: only the site's server reads it.
-- Apply with: supabase db query --linked -f supabase/site.sql
-- The login password of tsitser_site is set separately and kept in DATABASE_URL.
begin;

create schema if not exists site;

create table if not exists site.dots (
  id text primary key default gen_random_uuid()::text,
  parent_id text references site.dots (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 280),
  author text not null check (char_length(author) between 1 and 40),
  owner boolean not null default false,
  link_href text,
  link_label text,
  -- {"ru": {"text": "…", "author": "…", "linkLabel": "…"}}, for the owner's dots only.
  translations jsonb,
  -- Changed by the buttons in Telegram, or by hand in the dashboard, to publish or hide a comment with its branch.
  status text not null default 'review' check (status in ('published', 'review', 'rejected')),
  scores jsonb,
  ip_hash text,
  created_at timestamptz not null default now()
);

alter table site.dots add column if not exists translations jsonb;

create index if not exists dots_parent_id_idx on site.dots (parent_id);
create index if not exists dots_ip_hash_idx on site.dots (ip_hash, created_at);

do $$
begin
  if not exists (select from pg_roles where rolname = 'tsitser_site') then
    create role tsitser_site login noinherit connection limit 15;
  end if;
end $$;
alter role tsitser_site set statement_timeout = '5s';

revoke all on schema site from public;
grant usage on schema site to tsitser_site;
grant select, insert on site.dots to tsitser_site;
-- For the publish and reject buttons in Telegram.
grant update (status) on site.dots to tsitser_site;

alter table site.dots enable row level security;
drop policy if exists "site reads" on site.dots;
create policy "site reads" on site.dots for select to tsitser_site using (true);
drop policy if exists "site adds visitor comments" on site.dots;
create policy "site adds visitor comments" on site.dots for insert to tsitser_site
  with check (not owner);
drop policy if exists "site moderates visitor comments" on site.dots;
create policy "site moderates visitor comments" on site.dots for update to tsitser_site
  using (not owner) with check (not owner);

insert into site.dots (id, parent_id, author, owner, status, text, link_href, link_label, created_at) values
  ('root', null, 'Ruslan', true, 'published', 'Hi, I''m Ruslan. I make mobile apps. Pick any dot and leave a comment on it.', null, null, '2026-12-26 00:00:00+00'),
  ('repeat-tutor', 'root', 'Ruslan', true, 'published', 'My main app is Repeat Tutor. An AI tutor gives you a phrase, you say it out loud, it corrects you.', 'https://apps.apple.com/us/app/id6755615377', 'App Store', '2026-12-26 00:00:01+00'),
  ('language', 'repeat-tutor', 'Ruslan', true, 'published', 'Which language are you learning?', null, null, '2026-12-26 00:00:02+00'),
  ('flutter', 'root', 'Ruslan', true, 'published', 'I''ve worked with Flutter since 2020: in big teams, and in startups where I was the only developer.', null, null, '2026-12-26 00:00:03+00'),
  ('articles', 'flutter', 'Ruslan', true, 'published', 'I wrote a few articles about shaders, parallax and CI/CD in Flutter.', 'https://medium.com/@RuslanTsitser', 'Medium', '2026-12-26 00:00:04+00'),
  ('teaching', 'flutter', 'Ruslan', true, 'published', 'I have been teaching Flutter online since 2024.', null, null, '2026-12-26 00:00:05+00'),
  ('other-apps', 'root', 'Ruslan', true, 'published', 'I have other apps too: My Pregnancy Book, QWallet, Fast Translator.', 'https://apps.apple.com/us/developer/ruslan-tsitser/id1844632328', 'All apps', '2026-12-26 00:00:06+00'),
  ('brazil', 'root', 'Ruslan', true, 'published', 'I live in Florianópolis, Brazil.', null, null, '2026-12-26 00:00:07+00'),
  ('contact', 'root', 'Ruslan', true, 'published', 'You can email me at admin@tsitser.com or find me on LinkedIn.', 'https://www.linkedin.com/in/ruslan-tsitser/', 'LinkedIn', '2026-12-26 00:00:08+00')
on conflict (id) do nothing;

update site.dots set translations = v.t::jsonb
from (values
  ('root', '{"ru": {"text": "Привет, я Руслан. Делаю мобильные приложения. Выбери любую точку и оставь комментарий.", "author": "Руслан"}, "pt": {"text": "Oi, eu sou o Ruslan. Faço aplicativos para celular. Escolha qualquer ponto e deixe um comentário."}}'),
  ('repeat-tutor', '{"ru": {"text": "Моё главное приложение — Repeat Tutor. ИИ-тьютор даёт фразу, ты говоришь её вслух, он исправляет.", "author": "Руслан"}, "pt": {"text": "Meu app principal é o Repeat Tutor. Um tutor de IA dá uma frase, você fala em voz alta e ele corrige."}}'),
  ('language', '{"ru": {"text": "Какой язык ты учишь?", "author": "Руслан"}, "pt": {"text": "Que idioma você está aprendendo?"}}'),
  ('flutter', '{"ru": {"text": "Работаю с Flutter с 2020 года: и в больших командах, и в стартапах, где был единственным разработчиком.", "author": "Руслан"}, "pt": {"text": "Trabalho com Flutter desde 2020: em equipes grandes e em startups onde eu era o único desenvolvedor."}}'),
  ('articles', '{"ru": {"text": "Написал несколько статей о шейдерах, параллаксе и CI/CD во Flutter.", "author": "Руслан"}, "pt": {"text": "Escrevi alguns artigos sobre shaders, parallax e CI/CD em Flutter."}}'),
  ('teaching', '{"ru": {"text": "С 2024 года преподаю Flutter онлайн.", "author": "Руслан"}, "pt": {"text": "Desde 2024 também ensino Flutter online."}}'),
  ('other-apps', '{"ru": {"text": "У меня есть и другие приложения: My Pregnancy Book, QWallet, Fast Translator.", "author": "Руслан", "linkLabel": "Все приложения"}, "pt": {"text": "Também tenho outros apps: My Pregnancy Book, QWallet, Fast Translator.", "linkLabel": "Todos os apps"}}'),
  ('brazil', '{"ru": {"text": "Живу во Флорианополисе, в Бразилии.", "author": "Руслан"}, "pt": {"text": "Moro em Florianópolis."}}'),
  ('contact', '{"ru": {"text": "Мне можно написать на admin@tsitser.com или найти меня в LinkedIn.", "author": "Руслан"}, "pt": {"text": "Escreva para admin@tsitser.com ou me encontre no LinkedIn."}}')
) as v (id, t)
where dots.id = v.id;

commit;
