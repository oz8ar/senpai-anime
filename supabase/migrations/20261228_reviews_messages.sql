-- Public anime reviews and private messages for mutual follows.
-- Run after 20261228_community_tools.sql on an existing project.

-- Existing databases may still have a legacy video_url column. Keep the column
-- for compatibility, but remove all browser-role access to it and its writes.
revoke all on public.episodes from anon, authenticated;
grant select (id, anime_id, tmdb_id, season_number, episode_number, title, title_ar, title_en, air_date, tmdb_synced_at, is_published, created_at) on public.episodes to anon, authenticated;
do $$
begin
  if exists (select 1 from pg_attribute where attrelid = 'public.episodes'::regclass and attname = 'video_url' and not attisdropped) then
    execute 'revoke select (video_url), insert (video_url), update (video_url) on public.episodes from anon, authenticated';
  end if;
end;
$$;
do $$
begin
  if to_regclass('public.watch_progress') is not null then
    execute 'revoke all on public.watch_progress from anon, authenticated';
  end if;
end;
$$;

create table if not exists public.anime_reviews (
  id uuid primary key default gen_random_uuid(),
  anime_id uuid not null references public.anime (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(trim(body)) between 3 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (anime_id, user_id)
);
create index if not exists anime_reviews_title_created_idx on public.anime_reviews (anime_id, created_at desc);
alter table public.anime_reviews enable row level security;
revoke all on public.anime_reviews from anon, authenticated;
grant select (anime_id, user_id) on public.anime_reviews to authenticated;
grant insert (anime_id, user_id, body) on public.anime_reviews to authenticated;
grant update (body, updated_at) on public.anime_reviews to authenticated;
grant delete on public.anime_reviews to authenticated;

drop policy if exists "Public read reviews for published anime" on public.anime_reviews;
drop policy if exists "Members read own review keys" on public.anime_reviews;
create policy "Members read own review keys" on public.anime_reviews for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "Members write own reviews" on public.anime_reviews;
create policy "Members write own reviews" on public.anime_reviews for insert to authenticated
  with check ((select auth.uid()) = user_id
    and exists (select 1 from public.anime a where a.id = anime_id and a.is_published));
drop policy if exists "Members edit own reviews" on public.anime_reviews;
create policy "Members edit own reviews" on public.anime_reviews for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id
    and exists (select 1 from public.anime a where a.id = anime_id and a.is_published));
drop policy if exists "Members delete own reviews" on public.anime_reviews;
create policy "Members delete own reviews" on public.anime_reviews for delete to authenticated
  using ((select auth.uid()) = user_id);

create or replace view public.anime_review_feed
with (security_barrier = true)
as
select r.id, r.anime_id,
  case when p.is_profile_public or (select auth.uid()) = r.user_id then r.user_id else null end as user_id,
  case when p.is_profile_public or (select auth.uid()) = r.user_id then p.display_name else null end as display_name,
  case when p.is_profile_public or (select auth.uid()) = r.user_id then p.avatar_url else null end as avatar_url,
  r.body, r.created_at, r.updated_at
from public.anime_reviews r
join public.profiles p on p.id = r.user_id
join public.anime a on a.id = r.anime_id and a.is_published
where not private.users_blocked((select auth.uid()), r.user_id);
grant select on public.anime_review_feed to anon, authenticated;

create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (sender_id <> recipient_id)
);
create index if not exists direct_messages_conversation_idx
  on public.direct_messages (sender_id, recipient_id, created_at desc);
create index if not exists direct_messages_inbox_idx
  on public.direct_messages (recipient_id, read_at, created_at desc);
alter table public.direct_messages enable row level security;
revoke all on public.direct_messages from anon, authenticated;
grant select on public.direct_messages to authenticated;
grant insert (sender_id, recipient_id, body) on public.direct_messages to authenticated;
grant update (read_at) on public.direct_messages to authenticated;

drop policy if exists "Friends read direct messages" on public.direct_messages;
create policy "Friends read direct messages" on public.direct_messages for select to authenticated
  using (((select auth.uid()) = sender_id or (select auth.uid()) = recipient_id)
    and exists (select 1 from public.user_follows f where f.follower_id = sender_id and f.following_id = recipient_id)
    and exists (select 1 from public.user_follows f where f.follower_id = recipient_id and f.following_id = sender_id)
    and not private.users_blocked(sender_id, recipient_id));
drop policy if exists "Friends send direct messages" on public.direct_messages;
create policy "Friends send direct messages" on public.direct_messages for insert to authenticated
  with check ((select auth.uid()) = sender_id and sender_id <> recipient_id
    and exists (select 1 from public.user_follows f where f.follower_id = sender_id and f.following_id = recipient_id)
    and exists (select 1 from public.user_follows f where f.follower_id = recipient_id and f.following_id = sender_id)
    and not private.users_blocked(sender_id, recipient_id));
drop policy if exists "Recipients mark direct messages read" on public.direct_messages;
create policy "Recipients mark direct messages read" on public.direct_messages for update to authenticated
  using ((select auth.uid()) = recipient_id
    and exists (select 1 from public.user_follows f where f.follower_id = sender_id and f.following_id = recipient_id)
    and exists (select 1 from public.user_follows f where f.follower_id = recipient_id and f.following_id = sender_id)
    and not private.users_blocked(sender_id, recipient_id))
  with check ((select auth.uid()) = recipient_id);
