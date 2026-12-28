-- Run this entire file in Supabase SQL Editor for the production project.
-- Public content is metadata and poster art. Only publish media you have rights to distribute.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'مشاهد',
  avatar_url text,
  role text not null default 'user' check (role in ('user', 'admin')),
  is_profile_public boolean not null default true,
  share_watchlist boolean not null default false,
  share_activity boolean not null default false,
  share_ratings boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1), 'مشاهد')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  );
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

create or replace function public.is_public_profile(target_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = target_id and p.is_profile_public);
$$;
revoke all on function public.is_public_profile(uuid) from public;
grant execute on function public.is_public_profile(uuid) to anon, authenticated;

create table if not exists public.anime (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  title_ar text,
  title_en text,
  original_title text,
  description text not null default '',
  description_ar text,
  description_en text,
  year integer check (year is null or year between 1900 and 2200),
  genres text[] not null default '{}',
  episode_count integer not null default 0 check (episode_count >= 0),
  status text not null default 'ongoing' check (status in ('ongoing', 'completed', 'upcoming')),
  poster_path text,
  tmdb_id bigint unique,
  tmdb_synced_at timestamptz,
  episodes_synced_at timestamptz,
  is_published boolean not null default false,
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists anime_published_created_idx on public.anime (is_published, created_at desc);
create index if not exists anime_genres_gin_idx on public.anime using gin (genres);
create index if not exists anime_title_search_idx on public.anime using gin (to_tsvector('simple', title || ' ' || coalesce(original_title, '')));

create table if not exists public.episodes (
  id uuid primary key default gen_random_uuid(),
  anime_id uuid not null references public.anime (id) on delete cascade,
  tmdb_id bigint unique,
  season_number integer not null default 1 check (season_number >= 0),
  episode_number integer not null check (episode_number > 0),
  title text not null default '',
  title_ar text,
  title_en text,
  air_date date,
  tmdb_synced_at timestamptz,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  unique (anime_id, season_number, episode_number)
);
create index if not exists episodes_anime_order_idx on public.episodes (anime_id, season_number, episode_number);

create table if not exists public.tmdb_sync_state (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.tmdb_sync_state enable row level security;
revoke all on public.tmdb_sync_state from anon, authenticated;

create table if not exists public.watchlist (
  user_id uuid not null references auth.users (id) on delete cascade,
  anime_id uuid not null references public.anime (id) on delete cascade,
  status text not null default 'planned' check (status in ('planned', 'watching', 'completed', 'on_hold', 'dropped')),
  created_at timestamptz not null default now(),
  primary key (user_id, anime_id)
);

create table if not exists public.ratings (
  user_id uuid not null references auth.users (id) on delete cascade,
  anime_id uuid not null references public.anime (id) on delete cascade,
  score integer not null check (score between 1 and 5),
  updated_at timestamptz not null default now(),
  primary key (user_id, anime_id)
);

create table if not exists public.user_follows (
  follower_id uuid not null references auth.users (id) on delete cascade,
  following_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint user_follows_no_self_follow check (follower_id <> following_id)
);
create index if not exists user_follows_following_idx on public.user_follows (following_id, created_at desc);

create table if not exists public.user_activity (
  id bigint generated by default as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  anime_id uuid not null references public.anime (id) on delete cascade,
  activity_type text not null check (activity_type in ('watchlist_added', 'watch_status', 'rated')),
  status text check (status is null or status in ('planned', 'watching', 'completed', 'on_hold', 'dropped')),
  score integer check (score is null or score between 1 and 5),
  created_at timestamptz not null default now()
);
create index if not exists user_activity_created_idx on public.user_activity (created_at desc);

create or replace view public.anime_rating_summary
with (security_barrier = true)
as
select anime_id, round(avg(score)::numeric, 1) as average_score, count(*)::integer as rating_count
from public.ratings
group by anime_id;
grant select on public.anime_rating_summary to anon, authenticated;

alter table public.profiles enable row level security;
alter table public.anime enable row level security;
alter table public.episodes enable row level security;
alter table public.watchlist enable row level security;
alter table public.ratings enable row level security;
alter table public.user_follows enable row level security;
alter table public.user_activity enable row level security;

revoke all on public.profiles, public.anime, public.episodes, public.watchlist, public.ratings, public.user_follows, public.user_activity from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, avatar_url, is_profile_public, share_watchlist, share_activity, share_ratings) on public.profiles to authenticated;
grant select on public.anime to anon, authenticated;
grant select (id, anime_id, tmdb_id, season_number, episode_number, title, title_ar, title_en, air_date, tmdb_synced_at, is_published, created_at) on public.episodes to anon, authenticated;
grant select on public.ratings to authenticated;
grant insert, update, delete on public.anime to authenticated;
grant select, insert, delete on public.watchlist to authenticated;
grant update (status) on public.watchlist to authenticated;
grant select, insert, update, delete on public.ratings to authenticated;
grant select on public.user_follows to anon, authenticated;
grant insert, delete on public.user_follows to authenticated;

drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile" on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists "Follow relationships are public" on public.user_follows;
create policy "Follow relationships are public" on public.user_follows
  for select to anon, authenticated using (
    (select auth.uid()) = follower_id or (select auth.uid()) = following_id or
    (public.is_public_profile(follower_id) and public.is_public_profile(following_id))
  );
drop policy if exists "Users follow other profiles" on public.user_follows;
create policy "Users follow other profiles" on public.user_follows
  for insert to authenticated with check ((select auth.uid()) = follower_id and follower_id <> following_id and public.is_public_profile(following_id));
drop policy if exists "Users remove their follows" on public.user_follows;
create policy "Users remove their follows" on public.user_follows
  for delete to authenticated using ((select auth.uid()) = follower_id);

create or replace function public.log_watchlist_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.user_activity (user_id, anime_id, activity_type, status)
    values (new.user_id, new.anime_id, 'watchlist_added', new.status);
  elsif old.status is distinct from new.status then
    insert into public.user_activity (user_id, anime_id, activity_type, status)
    values (new.user_id, new.anime_id, 'watch_status', new.status);
  end if;
  return new;
end;
$$;
drop trigger if exists log_watchlist_activity on public.watchlist;
create trigger log_watchlist_activity after insert or update of status on public.watchlist
  for each row execute function public.log_watchlist_activity();

create or replace function public.log_rating_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_activity (user_id, anime_id, activity_type, score)
  values (new.user_id, new.anime_id, 'rated', new.score);
  return new;
end;
$$;
drop trigger if exists log_rating_activity on public.ratings;
create trigger log_rating_activity after insert or update of score on public.ratings
  for each row execute function public.log_rating_activity();

create or replace view public.public_profile_directory
with (security_barrier = true)
as
select
  p.id,
  p.display_name,
  p.avatar_url,
  p.created_at,
  (select count(*)::integer from public.user_follows f where f.following_id = p.id) as followers_count,
  (select count(*)::integer from public.user_follows f where f.follower_id = p.id) as following_count,
  p.share_watchlist,
  p.share_activity,
  p.share_ratings,
  case when p.share_watchlist then (select count(*)::integer from public.watchlist w where w.user_id = p.id and w.status = 'completed') else 0 end as completed_count,
  case when p.share_ratings then (select count(*)::integer from public.ratings r where r.user_id = p.id) else 0 end as ratings_count
from public.profiles p
where p.is_profile_public;
grant select on public.public_profile_directory to anon, authenticated;

create or replace view public.public_shared_watchlists
with (security_barrier = true)
as
select w.user_id, w.anime_id, w.status, a.title, a.title_ar, a.title_en, a.poster_path, a.year
from public.watchlist w
join public.profiles p on p.id = w.user_id and p.is_profile_public and p.share_watchlist
join public.anime a on a.id = w.anime_id and a.is_published;
grant select on public.public_shared_watchlists to anon, authenticated;

create or replace view public.public_community_activity
with (security_barrier = true)
as
select ua.id, ua.user_id, p.display_name, p.avatar_url, ua.anime_id, ua.activity_type, ua.status, ua.score, ua.created_at,
  a.title, a.title_ar, a.title_en, a.poster_path
from public.user_activity ua
join public.profiles p on p.id = ua.user_id and p.is_profile_public and p.share_activity
join public.anime a on a.id = ua.anime_id and a.is_published;
grant select on public.public_community_activity to anon, authenticated;

drop policy if exists "Published anime are public" on public.anime;
create policy "Published anime are public" on public.anime for select to anon, authenticated
  using (is_published or (select public.is_admin()));
drop policy if exists "Admins insert anime" on public.anime;
create policy "Admins insert anime" on public.anime for insert to authenticated
  with check ((select public.is_admin()));
drop policy if exists "Admins update anime" on public.anime;
create policy "Admins update anime" on public.anime for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "Admins delete anime" on public.anime;
create policy "Admins delete anime" on public.anime for delete to authenticated
  using ((select public.is_admin()));

drop policy if exists "Published episodes are public" on public.episodes;
create policy "Published episodes are public" on public.episodes for select to anon, authenticated
  using (
    (select public.is_admin()) or (
      is_published and exists (
        select 1 from public.anime a where a.id = anime_id and a.is_published
      )
    )
  );
drop policy if exists "Admins insert episodes" on public.episodes;
create policy "Admins insert episodes" on public.episodes for insert to authenticated
  with check ((select public.is_admin()));
drop policy if exists "Admins update episodes" on public.episodes;
create policy "Admins update episodes" on public.episodes for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "Admins delete episodes" on public.episodes;
create policy "Admins delete episodes" on public.episodes for delete to authenticated
  using ((select public.is_admin()));

drop policy if exists "Users manage own watchlist" on public.watchlist;
create policy "Users manage own watchlist" on public.watchlist for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Ratings are readable" on public.ratings;
drop policy if exists "Users read own rating" on public.ratings;
create policy "Users read own rating" on public.ratings for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users manage own rating" on public.ratings;
create policy "Users manage own rating" on public.ratings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anime-posters', 'anime-posters', true, 2097152, array['image/jpeg','image/png','image/webp','image/avif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Poster images are public" on storage.objects;
create policy "Poster images are public" on storage.objects for select to anon, authenticated
  using (bucket_id = 'anime-posters');
drop policy if exists "Admins upload poster images" on storage.objects;
create policy "Admins upload poster images" on storage.objects for insert to authenticated
  with check (bucket_id = 'anime-posters' and (select public.is_admin()));
drop policy if exists "Admins update poster images" on storage.objects;
create policy "Admins update poster images" on storage.objects for update to authenticated
  using (bucket_id = 'anime-posters' and (select public.is_admin()))
  with check (bucket_id = 'anime-posters' and (select public.is_admin()));
drop policy if exists "Admins delete poster images" on storage.objects;
create policy "Admins delete poster images" on storage.objects for delete to authenticated
  using (bucket_id = 'anime-posters' and (select public.is_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-avatars', 'profile-avatars', true, 2097152, array['image/jpeg','image/png','image/webp','image/avif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Profile avatars are public" on storage.objects;
create policy "Profile avatars are public" on storage.objects for select to anon, authenticated
  using (bucket_id = 'profile-avatars');
drop policy if exists "Users upload their own profile avatar" on storage.objects;
create policy "Users upload their own profile avatar" on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Users update their own profile avatar" on storage.objects;
create policy "Users update their own profile avatar" on storage.objects for update to authenticated
  using (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Users delete their own profile avatar" on storage.objects;
create policy "Users delete their own profile avatar" on storage.objects for delete to authenticated
  using (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- After registering your own account, promote it with this query in SQL Editor:
-- update public.profiles set role = 'admin'
-- where id = (select id from auth.users where email = 'YOUR_EMAIL');

-- Community reports and user blocking.

create table if not exists public.user_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_no_self_block check (blocker_id <> blocked_id)
);
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;
create or replace function private.users_blocked(user_a uuid, user_b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = user_a and b.blocked_id = user_b)
       or (b.blocker_id = user_b and b.blocked_id = user_a)
  );
$$;
alter table public.user_blocks enable row level security;
revoke all on public.user_blocks from anon, authenticated;
grant select, insert, delete on public.user_blocks to authenticated;
revoke all on function private.users_blocked(uuid, uuid) from public;
grant execute on function private.users_blocked(uuid, uuid) to anon, authenticated;

drop policy if exists "Users see own blocks" on public.user_blocks;
create policy "Users see own blocks" on public.user_blocks for select to authenticated
  using ((select auth.uid()) = blocker_id);
drop policy if exists "Users block accounts" on public.user_blocks;
create policy "Users block accounts" on public.user_blocks for insert to authenticated
  with check ((select auth.uid()) = blocker_id and blocker_id <> blocked_id);
drop policy if exists "Users unblock accounts" on public.user_blocks;
create policy "Users unblock accounts" on public.user_blocks for delete to authenticated
  using ((select auth.uid()) = blocker_id);

create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  category text not null check (category in ('site_feedback', 'user_report', 'anime_report')),
  target_user_id uuid references auth.users (id) on delete cascade,
  anime_id uuid references public.anime (id) on delete cascade,
  message text not null check (char_length(trim(message)) between 8 and 1500),
  status text not null default 'open' check (status in ('open', 'reviewed', 'closed')),
  created_at timestamptz not null default now(),
  check ((category = 'user_report' and target_user_id is not null and anime_id is null) or (category = 'anime_report' and anime_id is not null and target_user_id is null) or (category = 'site_feedback' and target_user_id is null and anime_id is null))
);
create index if not exists content_reports_created_idx on public.content_reports (status, created_at desc);
alter table public.content_reports enable row level security;
revoke all on public.content_reports from anon, authenticated;
grant insert, select on public.content_reports to authenticated;
grant update (status) on public.content_reports to authenticated;

drop policy if exists "Members submit reports" on public.content_reports;
create policy "Members submit reports" on public.content_reports for insert to authenticated
  with check ((select auth.uid()) = reporter_id);
drop policy if exists "Admins read reports" on public.content_reports;
create policy "Admins read reports" on public.content_reports for select to authenticated
  using ((select public.is_admin()));
drop policy if exists "Admins update reports" on public.content_reports;
create policy "Admins update reports" on public.content_reports for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "Follow relationships are public" on public.user_follows;
create policy "Follow relationships are public" on public.user_follows for select to anon, authenticated using (
  ((select auth.uid()) = follower_id or (select auth.uid()) = following_id or
   (public.is_public_profile(follower_id) and public.is_public_profile(following_id)))
  and not private.users_blocked(follower_id, following_id)
);
drop policy if exists "Users follow other profiles" on public.user_follows;
create policy "Users follow other profiles" on public.user_follows for insert to authenticated
  with check ((select auth.uid()) = follower_id and follower_id <> following_id
    and public.is_public_profile(following_id) and not private.users_blocked(follower_id, following_id));

create or replace view public.my_blocked_profiles
with (security_barrier = true)
as
select b.blocked_id as id, p.display_name, p.avatar_url, b.created_at
from public.user_blocks b
join public.profiles p on p.id = b.blocked_id
where b.blocker_id = (select auth.uid());
grant select on public.my_blocked_profiles to authenticated;

create or replace view public.public_profile_directory
with (security_barrier = true)
as
select p.id, p.display_name, p.avatar_url, p.created_at,
  (select count(*)::integer from public.user_follows f where f.following_id = p.id) as followers_count,
  (select count(*)::integer from public.user_follows f where f.follower_id = p.id) as following_count,
  p.share_watchlist, p.share_activity, p.share_ratings,
  case when p.share_watchlist then (select count(*)::integer from public.watchlist w where w.user_id = p.id and w.status = 'completed') else 0 end as completed_count,
  case when p.share_ratings then (select count(*)::integer from public.ratings r where r.user_id = p.id) else 0 end as ratings_count
from public.profiles p
where p.is_profile_public and not private.users_blocked((select auth.uid()), p.id);
grant select on public.public_profile_directory to anon, authenticated;

create or replace view public.public_shared_watchlists
with (security_barrier = true)
as
select w.user_id, w.anime_id, w.status, a.title, a.title_ar, a.title_en, a.poster_path, a.year
from public.watchlist w
join public.profiles p on p.id = w.user_id and p.is_profile_public and p.share_watchlist
join public.anime a on a.id = w.anime_id and a.is_published
where not private.users_blocked((select auth.uid()), p.id);
grant select on public.public_shared_watchlists to anon, authenticated;

create or replace view public.public_community_activity
with (security_barrier = true)
as
select ua.id, ua.user_id, p.display_name, p.avatar_url, ua.anime_id, ua.activity_type, ua.status, ua.score, ua.created_at,
  a.title, a.title_ar, a.title_en, a.poster_path
from public.user_activity ua
join public.profiles p on p.id = ua.user_id and p.is_profile_public and p.share_activity
join public.anime a on a.id = ua.anime_id and a.is_published
where not private.users_blocked((select auth.uid()), p.id);
grant select on public.public_community_activity to anon, authenticated;

create or replace view public.admin_content_reports
with (security_barrier = true)
as
select r.id, r.reporter_id, r.category, r.target_user_id, r.anime_id, r.message, r.status, r.created_at,
  reporter.display_name as reporter_name,
  target.display_name as target_name,
  a.title, a.title_ar, a.title_en
from public.content_reports r
left join public.profiles reporter on reporter.id = r.reporter_id
left join public.profiles target on target.id = r.target_user_id
left join public.anime a on a.id = r.anime_id
where (select public.is_admin());
grant select on public.admin_content_reports to authenticated;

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
