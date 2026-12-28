-- Adds public viewer profiles and a secure follow relationship.
-- Run once in Supabase SQL Editor for an existing project.

create table if not exists public.user_follows (
  follower_id uuid not null references auth.users (id) on delete cascade,
  following_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint user_follows_no_self_follow check (follower_id <> following_id)
);

create index if not exists user_follows_following_idx on public.user_follows (following_id, created_at desc);

alter table public.user_follows enable row level security;
revoke all on public.user_follows from anon, authenticated;
grant select on public.user_follows to anon, authenticated;
grant insert, delete on public.user_follows to authenticated;

drop policy if exists "Follow relationships are public" on public.user_follows;
create policy "Follow relationships are public" on public.user_follows
  for select to anon, authenticated using (true);

drop policy if exists "Users follow other profiles" on public.user_follows;
create policy "Users follow other profiles" on public.user_follows
  for insert to authenticated
  with check ((select auth.uid()) = follower_id and follower_id <> following_id);

drop policy if exists "Users remove their follows" on public.user_follows;
create policy "Users remove their follows" on public.user_follows
  for delete to authenticated using ((select auth.uid()) = follower_id);

-- Exposes only community-safe profile fields. Email and role stay private.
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
