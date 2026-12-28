import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const tmdbToken = process.env.TMDB_API_READ_ACCESS_TOKEN;
const IMAGE_BASE = 'https://image.tmdb.org/t/p/w500';
const GENRES = {
  16: 'Animation', 10759: 'Action & Adventure', 35: 'Comedy', 80: 'Crime', 99: 'Documentary',
  18: 'Drama', 10751: 'Family', 10762: 'Kids', 9648: 'Mystery', 10763: 'News', 10764: 'Reality',
  10765: 'Sci-Fi & Fantasy', 10766: 'Soap', 10767: 'Talk', 10768: 'War & Politics', 37: 'Western',
};

const db = supabaseUrl && serviceKey
  ? createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function tmdb(path, params = {}) {
  if (!tmdbToken) throw fail(503, 'TMDB API token is not configured.');
  const url = new URL(`https://api.themoviedb.org/3${path}`);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, String(value)));
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${tmdbToken}`, accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw fail(response.status === 429 ? 429 : 502, `TMDB returned ${response.status}: ${detail.slice(0, 240)}`);
  }
  return response.json();
}

async function isAdminRequest(req) {
  if (!db || !publishableKey) return false;
  const authorization = req.headers.authorization || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token) return false;
  const authClient = createClient(supabaseUrl, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error } = await authClient.auth.getUser(token);
  if (error || !user) return false;
  const { data: profile } = await db.from('profiles').select('role').eq('id', user.id).maybeSingle();
  return profile?.role === 'admin';
}

async function readState(key, fallback = {}) {
  const { data, error } = await db.from('tmdb_sync_state').select('value').eq('key', key).maybeSingle();
  if (error) throw fail(500, `Could not read sync state: ${error.message}`);
  return data?.value || fallback;
}

async function writeState(key, value) {
  const { error } = await db.from('tmdb_sync_state').upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) throw fail(500, `Could not save sync state: ${error.message}`);
}

function datePart(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

function slug(id) { return `tmdb-${id}`; }

function mapAnime(summary, english, details = null, existingPoster = undefined) {
  const arabicName = summary?.name || details?.name || english?.name || details?.original_name || 'Untitled';
  const englishName = english?.name || details?.name || summary?.original_name || arabicName;
  const originalName = details?.original_name || summary?.original_name || english?.original_name || null;
  const firstAirDate = details?.first_air_date || summary?.first_air_date || english?.first_air_date;
  const year = firstAirDate ? Number(firstAirDate.slice(0, 4)) : null;
  const genres = details?.genres?.map((genre) => genre.name).filter(Boolean)
    || (summary?.genre_ids || english?.genre_ids || []).map((id) => GENRES[id]).filter(Boolean);
  const statusText = String(details?.status || '').toLowerCase();
  const status = year && year > new Date().getUTCFullYear() ? 'upcoming'
    : statusText === 'ended' || statusText === 'canceled' ? 'completed' : 'ongoing';
  const posterPath = details?.poster_path || summary?.poster_path || english?.poster_path;
  const row = {
    tmdb_id: Number(details?.id || summary?.id || english?.id),
    slug: slug(details?.id || summary?.id || english?.id),
    title: arabicName,
    title_ar: arabicName,
    title_en: englishName,
    original_title: originalName,
    description: summary?.overview || details?.overview || '',
    description_ar: summary?.overview || details?.overview || '',
    description_en: english?.overview || details?.overview || '',
    year: Number.isInteger(year) && year >= 1900 && year <= 2200 ? year : null,
    genres,
    is_published: true,
    poster_path: existingPoster && !String(existingPoster).startsWith(IMAGE_BASE) ? existingPoster : (posterPath ? `${IMAGE_BASE}${posterPath}` : existingPoster || null),
    tmdb_synced_at: new Date().toISOString(),
  };
  const episodeCount = details?.number_of_episodes ?? summary?.number_of_episodes;
  if (episodeCount !== undefined && episodeCount !== null) row.episode_count = Number(episodeCount) || 0;
  if (details?.status) row.status = status;
  return row;
}

async function saveAnimeRows(rows) {
  if (!rows.length) return;
  const ids = rows.map((row) => row.tmdb_id);
  const { data: oldRows, error: readError } = await db.from('anime').select('tmdb_id,poster_path').in('tmdb_id', ids);
  if (readError) throw fail(500, `Could not check existing anime: ${readError.message}`);
  const posters = new Map((oldRows || []).map((row) => [row.tmdb_id, row.poster_path]));
  const merged = rows.map((row) => {
    const oldPoster = posters.get(row.tmdb_id);
    return oldPoster && !String(oldPoster).startsWith(IMAGE_BASE) ? { ...row, poster_path: oldPoster } : { ...row, poster_path: row.poster_path || oldPoster || null };
  });
  const { error } = await db.from('anime').upsert(merged, { onConflict: 'tmdb_id' });
  if (error) throw fail(500, `Could not save anime: ${error.message}`);
}

async function syncCatalogBatch() {
  const state = await readState('catalog', { next_page: 1, total_pages: null, done: false });
  if (state.done) return { mode: 'catalog', imported: 0, done: true, nextPage: state.next_page };
  const page = Math.max(1, Number(state.next_page) || 1);
  const rows = [];
  let totalPages = Number(state.total_pages || 500);
  let processedPages = 0;
  for (let currentPage = page; currentPage < page + 10 && currentPage <= totalPages && currentPage <= 500; currentPage += 1) {
    const params = { with_genres: 16, with_origin_country: 'JP', include_adult: false, include_null_first_air_dates: false, sort_by: 'first_air_date.desc', page: currentPage };
    const [ar, en] = await Promise.all([
      tmdb('/discover/tv', { ...params, language: 'ar-SA' }),
      tmdb('/discover/tv', { ...params, language: 'en-US' }),
    ]);
    totalPages = Math.min(Number(ar.total_pages || en.total_pages || totalPages), 500);
    const englishById = new Map((en.results || []).map((item) => [item.id, item]));
    rows.push(...(ar.results || []).map((item) => mapAnime(item, englishById.get(item.id))));
    processedPages += 1;
  }
  await saveAnimeRows(rows);
  const nextPage = page + processedPages;
  const done = nextPage > totalPages;
  await writeState('catalog', { next_page: nextPage, total_pages: totalPages, done, imported: Number(state.imported || 0) + rows.length, last_page_at: new Date().toISOString() });
  return { mode: 'catalog', imported: rows.length, totalImported: Number(state.imported || 0) + rows.length, page, pages: processedPages, totalPages, nextPage, done };
}

async function refreshSeries(tmdbId, syncEpisodes = true) {
  const [ar, en] = await Promise.all([
    tmdb(`/tv/${tmdbId}`, { language: 'ar-SA' }),
    tmdb(`/tv/${tmdbId}`, { language: 'en-US' }),
  ]);
  const { data: existing, error: existingError } = await db.from('anime').select('id,poster_path').eq('tmdb_id', tmdbId).maybeSingle();
  if (existingError) throw fail(500, `Could not read anime: ${existingError.message}`);
  const row = mapAnime(ar, en, en, existing?.poster_path);
  await saveAnimeRows([row]);
  if (!existing?.id) return { updated: true, episodes: 0 };
  if (!syncEpisodes) {
    const episodeRows = [en.last_episode_to_air, en.next_episode_to_air].filter(Boolean).map((episode) => {
      const episodeAr = [ar.last_episode_to_air, ar.next_episode_to_air].find((item) => item?.id === episode.id) || {};
      const episodeNumber = Number(episode.episode_number);
      if (!Number.isInteger(episodeNumber) || episodeNumber < 1 || !episode.id) return null;
      const titleAr = episodeAr.name || episode.name || '';
      const titleEn = episode.name || titleAr;
      return { anime_id: existing.id, tmdb_id: Number(episode.id), season_number: Number(episode.season_number || 1), episode_number: episodeNumber, title: titleAr, title_ar: titleAr, title_en: titleEn, air_date: datePart(episode.air_date), tmdb_synced_at: new Date().toISOString(), is_published: true };
    }).filter(Boolean);
    if (episodeRows.length) {
      const { error } = await db.from('episodes').upsert(episodeRows, { onConflict: 'tmdb_id' });
      if (error) throw fail(500, `Could not save episode metadata: ${error.message}`);
    }
    return { updated: true, episodes: episodeRows.length };
  }

  const seasons = (en.seasons || []).filter((season) => Number.isInteger(Number(season.season_number)) && Number(season.season_number) >= 0);
  const seasonResults = await Promise.all(seasons.map(async (season) => {
    const n = Number(season.season_number);
    const [seasonAr, seasonEn] = await Promise.all([
      tmdb(`/tv/${tmdbId}/season/${n}`, { language: 'ar-SA' }),
      tmdb(`/tv/${tmdbId}/season/${n}`, { language: 'en-US' }),
    ]);
    const englishEpisodes = new Map((seasonEn.episodes || []).map((episode) => [episode.id, episode]));
    return (seasonAr.episodes || []).map((episode) => {
      const englishEpisode = englishEpisodes.get(episode.id) || {};
      const episodeNumber = Number(episode.episode_number);
      if (!Number.isInteger(episodeNumber) || episodeNumber < 1 || !episode.id) return null;
      const titleAr = episode.name || englishEpisode.name || '';
      const titleEn = englishEpisode.name || episode.name || '';
      return {
        anime_id: existing.id,
        tmdb_id: Number(episode.id),
        season_number: n,
        episode_number: episodeNumber,
        title: titleAr,
        title_ar: titleAr,
        title_en: titleEn,
        air_date: datePart(episode.air_date),
        tmdb_synced_at: new Date().toISOString(),
        is_published: true,
      };
    }).filter(Boolean);
  }));
  const episodeRows = seasonResults.flat();
  for (let start = 0; start < episodeRows.length; start += 300) {
    const { error } = await db.from('episodes').upsert(episodeRows.slice(start, start + 300), { onConflict: 'tmdb_id' });
    if (error) throw fail(500, `Could not save episode metadata: ${error.message}`);
  }
  await db.from('anime').update({ episodes_synced_at: new Date().toISOString() }).eq('id', existing.id);
  return { updated: true, episodes: episodeRows.length };
}

async function syncEpisodeRequest(animeId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(animeId || ''))) throw fail(400, 'Invalid anime id.');
  const { data: anime, error } = await db.from('anime').select('id,tmdb_id,episodes_synced_at').eq('id', animeId).maybeSingle();
  if (error) throw fail(500, error.message);
  if (!anime) throw fail(404, 'Anime not found.');
  if (!anime.tmdb_id) return { synced: false, reason: 'not-linked' };
  const last = anime.episodes_synced_at ? new Date(anime.episodes_synced_at).getTime() : 0;
  if (Date.now() - last < 12 * 60 * 60 * 1000) return { synced: false, reason: 'recently-synced' };
  await db.from('anime').update({ episodes_synced_at: new Date().toISOString() }).eq('id', anime.id);
  try {
    const result = await refreshSeries(Number(anime.tmdb_id), true);
    return { synced: true, episodes: result.episodes };
  } catch (error) {
    await db.from('anime').update({ episodes_synced_at: null }).eq('id', anime.id);
    throw error;
  }
}

async function syncChanges() {
  const stored = await readState('changes', {});
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const oldestAllowed = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const resumeFrom = stored.last_completed_date || yesterday;
  const state = stored.start_date && stored.end_date
    ? stored
    : { start_date: resumeFrom < oldestAllowed ? oldestAllowed : resumeFrom, end_date: today, page: 1, offset: 0 };
  const changePage = await tmdb('/tv/changes', { start_date: state.start_date, end_date: state.end_date, page: state.page || 1 });
  const results = changePage.results || [];
  const offset = Number(state.offset || 0);
  const batch = results.slice(offset, offset + 8);
  let synced = 0;
  async function processChange(item) {
    const { data: known, error: knownError } = await db.from('anime').select('id').eq('tmdb_id', item.id).maybeSingle();
    if (knownError) throw fail(500, knownError.message);
    if (known) { await refreshSeries(Number(item.id), false); return true; }
    try {
      const details = await tmdb(`/tv/${item.id}`, { language: 'en-US' });
      const genreIds = (details.genres || []).map((genre) => Number(genre.id));
      if (!genreIds.includes(16) || !(details.origin_country || []).includes('JP')) return false;
      const ar = await tmdb(`/tv/${item.id}`, { language: 'ar-SA' });
      await saveAnimeRows([mapAnime(ar, details, details)]);
      return true;
    } catch (error) {
      if (error.status === 404) return false;
      throw error;
    }
  }
  for (let start = 0; start < batch.length; start += 4) {
    const outcomes = await Promise.all(batch.slice(start, start + 4).map(processChange));
    synced += outcomes.filter(Boolean).length;
  }
  const nextOffset = offset + batch.length;
  let nextState;
  const totalPages = Number(changePage.total_pages || 1);
  if (nextOffset < results.length) nextState = { ...state, offset: nextOffset };
  else if (Number(state.page || 1) < totalPages) nextState = { ...state, page: Number(state.page || 1) + 1, offset: 0 };
  else nextState = { last_completed_date: state.end_date, start_date: null, end_date: null, page: 1, offset: 0 };
  await writeState('changes', nextState);
  return { mode: 'changes', synced, pending: Boolean(nextState.start_date), page: nextState.page, offset: nextState.offset };
}

async function refreshCatalogCycle() {
  const state = await readState('catalog', { next_page: 1, total_pages: null, done: false });
  if (!state.done) return syncCatalogBatch();
  const totalPages = Math.min(Number(state.total_pages) || 1, 500);
  const requestedPage = Math.max(1, Number(state.refresh_page) || 1);
  const page = requestedPage > totalPages ? 1 : requestedPage;
  const rows = [];
  let pages = 0;
  for (let currentPage = page; currentPage < page + 10 && currentPage <= totalPages; currentPage += 1) {
    const params = { with_genres: 16, with_origin_country: 'JP', include_adult: false, include_null_first_air_dates: false, sort_by: 'first_air_date.desc', page: currentPage };
    const [ar, en] = await Promise.all([
      tmdb('/discover/tv', { ...params, language: 'ar-SA' }),
      tmdb('/discover/tv', { ...params, language: 'en-US' }),
    ]);
    const englishById = new Map((en.results || []).map((item) => [item.id, item]));
    rows.push(...(ar.results || []).map((item) => mapAnime(item, englishById.get(item.id))));
    pages += 1;
  }
  await saveAnimeRows(rows);
  const nextPage = page + pages;
  const refreshPage = nextPage > totalPages ? 1 : nextPage;
  await writeState('catalog', { ...state, refresh_page: refreshPage, last_refresh_at: new Date().toISOString() });
  return { mode: 'catalog-refresh', refreshed: rows.length, page, pages, totalPages, nextPage: refreshPage };
}

async function pruneExpiredEpisodeMetadata() {
  const cutoff = new Date(Date.now() - 150 * 24 * 60 * 60 * 1000).toISOString();
  const { data: staleVideoRows, error: readError } = await db.from('episodes')
    .select('id').not('tmdb_id', 'is', null).not('video_url', 'is', null).lt('tmdb_synced_at', cutoff).limit(500);
  if (readError) throw fail(500, `Could not check old episode metadata: ${readError.message}`);
  const ids = (staleVideoRows || []).map((row) => row.id);
  for (let start = 0; start < ids.length; start += 200) {
    const { error } = await db.from('episodes').update({ tmdb_id: null, title: '', title_ar: null, title_en: null, air_date: null, tmdb_synced_at: null }).in('id', ids.slice(start, start + 200));
    if (error) throw fail(500, `Could not expire old episode metadata: ${error.message}`);
  }
  const { error: deleteError } = await db.from('episodes').delete()
    .not('tmdb_id', 'is', null).is('video_url', null).lt('tmdb_synced_at', cutoff);
  if (deleteError) throw fail(500, `Could not delete old episode metadata: ${deleteError.message}`);
  return { cleared: ids.length };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!db) throw fail(503, 'Supabase server credentials are not configured.');
    if (req.method === 'GET') {
      const secret = process.env.CRON_SECRET;
      if (!secret || req.headers.authorization !== `Bearer ${secret}`) throw fail(401, 'Unauthorized.');
      const [changes, catalog] = await Promise.all([syncChanges(), refreshCatalogCycle()]);
      const expiredEpisodes = await pruneExpiredEpisodeMetadata();
      return res.status(200).json({ changes, catalog, expiredEpisodes });
    }
    if (req.method !== 'POST') throw fail(405, 'Method not allowed.');
    const action = req.body?.action;
    if (action === 'episodes') return res.status(200).json(await syncEpisodeRequest(req.body?.animeId));
    if (!(await isAdminRequest(req))) throw fail(403, 'Admin access is required.');
    if (action === 'catalog') return res.status(200).json(await syncCatalogBatch());
    if (action === 'refresh') {
      const id = Number(req.body?.tmdbId);
      if (!Number.isInteger(id) || id <= 0) throw fail(400, 'Invalid TMDB id.');
      return res.status(200).json(await refreshSeries(id, true));
    }
    throw fail(400, 'Unknown sync action.');
  } catch (error) {
    const status = Number(error.status) || 500;
    return res.status(status).json({ error: error.message || 'TMDB sync failed.' });
  }
}
