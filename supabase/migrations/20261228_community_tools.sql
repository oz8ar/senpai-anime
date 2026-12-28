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
