-- Run this entire file in Supabase SQL Editor for the production project.
-- Public content is metadata and poster art. Only publish media you have rights to distribute.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'مشاهد',
  avatar_url text,
  role text not null default 'user' check (role in ('user', 'admin')),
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
  video_url text,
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

create table if not exists public.watch_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  anime_id uuid not null references public.anime (id) on delete cascade,
  episode_number integer not null default 1 check (episode_number > 0),
  position_seconds integer not null default 0 check (position_seconds >= 0),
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

alter table public.profiles enable row level security;
alter table public.anime enable row level security;
alter table public.episodes enable row level security;
alter table public.watchlist enable row level security;
alter table public.ratings enable row level security;
alter table public.watch_progress enable row level security;
alter table public.user_follows enable row level security;

revoke all on public.profiles, public.anime, public.episodes, public.watchlist, public.ratings, public.watch_progress, public.user_follows from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, avatar_url) on public.profiles to authenticated;
grant select on public.anime, public.episodes, public.ratings to anon, authenticated;
grant insert, update, delete on public.anime, public.episodes to authenticated;
grant select, insert, delete on public.watchlist to authenticated;
grant select, insert, update, delete on public.ratings, public.watch_progress to authenticated;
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
  for select to anon, authenticated using (true);
drop policy if exists "Users follow other profiles" on public.user_follows;
create policy "Users follow other profiles" on public.user_follows
  for insert to authenticated with check ((select auth.uid()) = follower_id and follower_id <> following_id);
drop policy if exists "Users remove their follows" on public.user_follows;
create policy "Users remove their follows" on public.user_follows
  for delete to authenticated using ((select auth.uid()) = follower_id);

create or replace view public.public_profile_directory
with (security_barrier = true)
as
select
  p.id,
  p.display_name,
  p.avatar_url,
  p.created_at,
  (select count(*)::integer from public.user_follows f where f.following_id = p.id) as followers_count,
  (select count(*)::integer from public.user_follows f where f.follower_id = p.id) as following_count
from public.profiles p;
grant select on public.public_profile_directory to anon, authenticated;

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
create policy "Ratings are readable" on public.ratings for select to anon, authenticated using (true);
drop policy if exists "Users manage own rating" on public.ratings;
create policy "Users manage own rating" on public.ratings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users manage own progress" on public.watch_progress;
create policy "Users manage own progress" on public.watch_progress for all to authenticated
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
