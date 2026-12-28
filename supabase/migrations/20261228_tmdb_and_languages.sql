-- Run this migration once if you already installed an earlier version of schema.sql.
alter table public.anime
  add column if not exists title_ar text,
  add column if not exists title_en text,
  add column if not exists description_ar text,
  add column if not exists description_en text,
  add column if not exists tmdb_id bigint,
  add column if not exists tmdb_synced_at timestamptz,
  add column if not exists episodes_synced_at timestamptz;

create unique index if not exists anime_tmdb_id_unique on public.anime (tmdb_id);

alter table public.episodes
  add column if not exists tmdb_id bigint,
  add column if not exists season_number integer not null default 1,
  add column if not exists title_ar text,
  add column if not exists title_en text,
  add column if not exists air_date date,
  add column if not exists tmdb_synced_at timestamptz;

alter table public.episodes drop constraint if exists episodes_anime_id_episode_number_key;
create unique index if not exists episodes_anime_season_episode_unique
  on public.episodes (anime_id, season_number, episode_number);
create unique index if not exists episodes_tmdb_id_unique on public.episodes (tmdb_id);
drop index if exists public.episodes_anime_order_idx;
create index if not exists episodes_anime_order_idx on public.episodes (anime_id, season_number, episode_number);

create table if not exists public.tmdb_sync_state (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.tmdb_sync_state enable row level security;
revoke all on public.tmdb_sync_state from anon, authenticated;
