import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { isSupabaseConfigured, supabase } from './supabase.js';
import { animeDescription, animeTitle, genreLabel, t } from './i18n.js';
import AccountPage from './AccountPage.jsx';
import { CommunityPage, PublicProfilePage, NotificationsPanel, communityRankKey } from './SocialPages.jsx';
import { CalendarPage, InfoPage } from './InfoPages.jsx';
import './style.css';
import './account.css';
import './social.css';

const DEFAULT_GENRES = ['أكشن', 'مغامرة', 'خيال', 'غموض', 'دراما', 'رومانسي', 'كوميدي', 'خيال علمي', 'رياضي'];
const PALETTE = ['linear-gradient(145deg,#33243e,#9d6187 55%,#edb182)', 'linear-gradient(145deg,#183b44,#5a9e8f 55%,#e8d08a)', 'linear-gradient(145deg,#1d2b49,#5477ad 55%,#a6c7de)', 'linear-gradient(145deg,#442735,#bd625f 55%,#f0bd78)'];
const GENRE_MAP = { action: 'أكشن', adventure: 'مغامرة', fantasy: 'خيال', mystery: 'غموض', drama: 'دراما', romance: 'رومانسي', comedy: 'كوميدي', 'sci-fi': 'خيال علمي', 'science fiction': 'خيال علمي', sports: 'رياضي' };

function slugify(input) {
  return String(input || '').trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 90) || `anime-${crypto.randomUUID()}`;
}

function posterUrl(path) {
  if (!path) return '';
  if (/^https:\/\//i.test(path)) return path;
  return supabase.storage.from('anime-posters').getPublicUrl(path).data.publicUrl;
}

function routeFromHash() {
  const hash = window.location.hash.slice(1);
  const profileMatch = hash.match(/^profile\/([0-9a-f-]+)$/i);
  if (profileMatch) return { page: 'profile', profileId: profileMatch[1], animeSlug: null };
  const animeMatch = hash.match(/^anime\/(.+)$/i);
  if (animeMatch) {
    try { return { page: 'anime', profileId: null, animeSlug: decodeURIComponent(animeMatch[1]) }; }
    catch { return { page: 'home', profileId: null, animeSlug: null }; }
  }
  if (['home', 'list', 'account', 'settings', 'community', 'calendar', 'about', 'privacy', 'terms', 'contact'].includes(hash)) return { page: hash, profileId: null, animeSlug: null };
  const path = window.location.pathname.replace(/^\/+|\/+$/g, '');
  const pathProfileMatch = path.match(/^profile\/([0-9a-f-]+)$/i);
  if (pathProfileMatch) return { page: 'profile', profileId: pathProfileMatch[1], animeSlug: null };
  const pathAnimeMatch = window.location.pathname.match(/^\/anime\/([^/]+)\/?$/i);
  if (pathAnimeMatch) {
    try { return { page: 'anime', profileId: null, animeSlug: decodeURIComponent(pathAnimeMatch[1]) }; }
    catch { return { page: 'home', profileId: null, animeSlug: null }; }
  }
  if (['home', 'list', 'account', 'settings', 'community', 'calendar', 'about', 'privacy', 'terms', 'contact'].includes(path)) return { page: path || 'home', profileId: null, animeSlug: null };
  return { page: 'home', profileId: null, animeSlug: null };
}

function youtubeEmbedUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (!['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'youtu.be'].includes(host)) return '';
    let id = '';
    if (host === 'youtu.be') id = url.pathname.split('/').filter(Boolean)[0] || '';
    else if (url.pathname === '/watch') id = url.searchParams.get('v') || '';
    else id = url.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/)?.[1] || '';
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0` : '';
  } catch {
    return '';
  }
}

function isSupportedVideoUrl(value) {
  if (youtubeEmbedUrl(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && /\.mp4$/i.test(url.pathname);
  } catch {
    return false;
  }
}

function parseCsv(text) {
  const rows = []; let row = []; let field = ''; let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && !field) quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  row.push(field); if (row.some((cell) => cell.trim())) rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows.shift().map((h) => h.replace(/^\uFEFF/, '').trim().toLowerCase());
  return rows.filter((cells) => cells.some((cell) => cell.trim())).map((cells) => Object.fromEntries(headers.map((h, i) => [h, (cells[i] || '').trim()])));
}

function importValue(row, names) {
  const entries = Object.entries(row || {}).map(([key, value]) => [key.trim().toLowerCase(), value]);
  for (const name of names) {
    const found = entries.find(([key]) => key === name.toLowerCase());
    if (found) return found[1];
  }
  return '';
}

function toAnimeRow(row, index) {
  const title = String(importValue(row, ['title', 'name', 'title_ar', 'arabic_title', 'اسم', 'اسم الانمي', 'اسم الأنمي'])).trim();
  const titleEn = String(importValue(row, ['title_en', 'english_title', 'name_en'])).trim();
  if (!title) return null;
  const rawGenre = String(importValue(row, ['genre', 'category', 'التصنيف', 'النوع']) || 'مغامرة').trim();
  const genres = rawGenre.split(/[|;،]/).map((genre) => GENRE_MAP[genre.trim().toLowerCase()] || genre.trim()).filter(Boolean);
  const yearValue = Number(importValue(row, ['year', 'release_year', 'السنة', 'سنة الإصدار']));
  const episodeValue = Number(importValue(row, ['episodes', 'episode_count', 'عدد الحلقات', 'الحلقات']));
  const description = String(importValue(row, ['description', 'synopsis', 'desc', 'الوصف', 'النبذة']) || '').trim();
  return {
    slug: `${slugify(title)}-${yearValue || new Date().getFullYear()}`,
    title,
    title_ar: title,
    title_en: titleEn || null,
    original_title: String(importValue(row, ['original_title', 'japanese_title'])).trim() || null,
    description,
    description_ar: description,
    year: yearValue >= 1900 && yearValue <= 2200 ? yearValue : null,
    genres,
    episode_count: Number.isInteger(episodeValue) && episodeValue >= 0 ? episodeValue : 0,
    status: 'ongoing',
    is_published: true,
  };
}

function App() {
  const route = routeFromHash();
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [anime, setAnime] = useState([]);
  const [watchlist, setWatchlist] = useState([]);
  const [watchlistStatuses, setWatchlistStatuses] = useState({});
  const [followUpdates, setFollowUpdates] = useState([]);
  const [communityActivity, setCommunityActivity] = useState([]);
  const [publicSharedWatchlist, setPublicSharedWatchlist] = useState([]);
  const [publicProfileActivity, setPublicProfileActivity] = useState([]);
  const [people, setPeople] = useState([]);
  const [followingPeople, setFollowingPeople] = useState([]);
  const [blockedProfiles, setBlockedProfiles] = useState([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [peopleQuery, setPeopleQuery] = useState('');
  const [profileTargetId, setProfileTargetId] = useState(route.profileId);
  const [animeSlug, setAnimeSlug] = useState(route.animeSlug);
  const [upcomingEpisodes, setUpcomingEpisodes] = useState([]);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [reportTarget, setReportTarget] = useState(null);
  const [publicProfile, setPublicProfile] = useState(null);
  const [socialBusyId, setSocialBusyId] = useState('');
  const [mySocialProfile, setMySocialProfile] = useState(null);
  const [myFollowersCount, setMyFollowersCount] = useState(0);
  const [statusFilter, setStatusFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationSeenIds, setNotificationSeenIds] = useState([]);
  const [progress, setProgress] = useState([]);
  const [ratings, setRatings] = useState([]);
  const [myRatings, setMyRatings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [genre, setGenre] = useState(() => localStorage.getItem('senpai-language') === 'en' ? 'All' : 'الكل');
  const [page, setPage] = useState(route.page);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [selected, setSelected] = useState(null);
  const [episodes, setEpisodes] = useState([]);
  const [playerEpisode, setPlayerEpisode] = useState(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [sort, setSort] = useState('newest');
  const [lang, setLang] = useState(() => localStorage.getItem('senpai-language') === 'en' ? 'en' : 'ar');
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [visibleCount, setVisibleCount] = useState(48);
  const progressSavedAt = useRef(0);
  const searchInputRef = useRef(null);
  const tx = (key) => t(lang, key);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('senpai-language', lang);
  }, [lang]);

  useEffect(() => {
    const pageTitleKey = page === 'settings' ? 'settings' : page === 'calendar' ? 'upcomingCalendar' : page === 'community' ? 'communityTitle' : page === 'profile' ? 'publicProfile' : page === 'list' ? 'watchlist' : page === 'account' ? 'accountTitle' : ['about', 'privacy', 'terms', 'contact'].includes(page) ? page : 'home';
    const currentTitle = selected ? animeTitle(selected, lang) : page === 'home' ? (lang === 'ar' ? 'سِنباي — عالمك يبدأ بحلقة' : 'Senpai — Your anime world') : `${tx(pageTitleKey)} — Senpai`;
    const pageDescription = page === 'home' ? tx('bannerBody') : page === 'calendar' ? tx('calendarDescription') : page === 'contact' ? tx('contactDescription') : page === 'privacy' ? (lang === 'ar' ? 'تعرف على البيانات المحفوظة في حسابك وكيف تتحكم بمشاركتها.' : 'Learn what account data is stored and how you control sharing.') : page === 'terms' ? (lang === 'ar' ? 'قواعد استخدام سِنباي والحفاظ على مجتمع آمن ومحترم.' : 'Senpai usage rules for a safe and respectful community.') : page === 'about' ? (lang === 'ar' ? 'اكتشف طريقة عمل مكتبة سِنباي وبيانات الأنمي.' : 'Learn how the Senpai anime library works.') : tx('communityDescription');
    const description = selected ? animeDescription(selected, lang) || tx('noSynopsis') : pageDescription;
    document.title = currentTitle;
    const writeMeta = (selector, attribute, value) => {
      let element = document.head.querySelector(selector);
      if (!element) { element = document.createElement('meta'); element.setAttribute(attribute, selector.includes('property=') ? selector.match(/property="([^"]+)/)?.[1] : selector.match(/name="([^"]+)/)?.[1]); document.head.appendChild(element); }
      element.setAttribute('content', value);
    };
    writeMeta('meta[name="description"]', 'name', description);
    writeMeta('meta[property="og:title"]', 'property', currentTitle);
    writeMeta('meta[property="og:description"]', 'property', description);
    writeMeta('meta[property="og:url"]', 'property', window.location.href);
    writeMeta('meta[property="og:type"]', 'property', selected ? 'video.tv_show' : 'website');
    const poster = selected?.poster_path ? posterUrl(selected.poster_path) : '';
    writeMeta('meta[property="og:image"]', 'property', poster || `${window.location.origin}/favicon.svg`);
    let canonical = document.head.querySelector('link[rel="canonical"]');
    if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.appendChild(canonical); }
    canonical.href = `${window.location.origin}${window.location.pathname}`;
  }, [selected, page, lang]);

  useEffect(() => {
    const syncRoute = () => {
      const next = routeFromHash();
      setPage(next.page);
      setProfileTargetId(next.profileId);
      setAnimeSlug(next.animeSlug);
      setMobileMenu(false);
      setSearchOpen(false);
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  const notify = useCallback((message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3200);
  }, []);

  const loadData = useCallback(async () => {
    if (!supabase) { setLoading(false); return; }
    setLoading(true); setError('');
    try {
      const titles = [];
      for (let from = 0; ; from += 1000) {
        const { data: batch, error: titleError } = await supabase.from('anime').select('*').order('created_at', { ascending: false }).range(from, from + 999);
        if (titleError) throw titleError;
        titles.push(...(batch || []));
        if (!batch || batch.length < 1000) break;
      }
      setAnime(titles);

      const { data: ratingSummary, error: ratingsError } = await supabase.from('anime_rating_summary').select('anime_id,average_score,rating_count');
      if (ratingsError) throw ratingsError;
      setRatings(ratingSummary || []);

      if (user) {
        const [listResult, progressResult, myRatingsResult] = await Promise.all([
          supabase.from('watchlist').select('anime_id,status').eq('user_id', user.id),
          supabase.from('watch_progress').select('*').eq('user_id', user.id).order('updated_at', { ascending: false }),
          supabase.from('ratings').select('user_id,anime_id,score').eq('user_id', user.id),
        ]);
        if (listResult.error || progressResult.error || myRatingsResult.error) throw listResult.error || progressResult.error || myRatingsResult.error;
        const followedIds = (listResult.data || []).map((item) => item.anime_id);
        setWatchlist(followedIds);
        setWatchlistStatuses(Object.fromEntries((listResult.data || []).map((item) => [item.anime_id, item.status || 'planned'])));
        setProgress(progressResult.data || []);
        setMyRatings(myRatingsResult.data || []);
        if (!followedIds.length) setFollowUpdates([]);
      } else { setWatchlist([]); setWatchlistStatuses({}); setProgress([]); setMyRatings([]); setFollowUpdates([]); }
    } catch (cause) {
      setError(`${tx('loadError')}: ${cause.message}`);
    } finally {
      setLoading(false);
    }
  }, [user, lang]);

  useEffect(() => {
    if (!supabase) { setLoading(false); return undefined; }
    let alive = true;
    supabase.auth.getSession().then(({ data }) => { if (alive) setUser(data.session?.user || null); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user || null);
      if (event === 'PASSWORD_RECOVERY') { setAuthMode('update'); setAuthOpen(true); }
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!supabase) return;
    if (!user) { setProfile(null); return; }
    supabase.from('profiles').select('id,display_name,avatar_url,role,is_profile_public,share_watchlist,share_activity,share_ratings').eq('id', user.id).maybeSingle()
      .then(({ data, error: profileError }) => { if (profileError) setError(`${tx('loadError')}: ${profileError.message}`); setProfile(data); });
  }, [user, lang]);

  useEffect(() => {
    if (!supabase || !user) { setMySocialProfile(null); return undefined; }
    let alive = true;
    supabase.from('public_profile_directory').select('*').eq('id', user.id).maybeSingle()
      .then(({ data, error: socialError }) => {
        if (!alive) return;
        if (socialError) setError(`${tx('loadError')}: ${socialError.message}`);
        setMySocialProfile(data || null);
      });
    return () => { alive = false; };
  }, [user, lang]);

  useEffect(() => {
    if (!supabase || !user) { setBlockedProfiles([]); return undefined; }
    let alive = true;
    supabase.from('my_blocked_profiles').select('id,display_name,avatar_url,created_at').order('created_at', { ascending: false })
      .then(({ data, error: blockedError }) => {
        if (!alive) return;
        if (blockedError) setError(`${tx('loadError')}: ${blockedError.message}`);
        setBlockedProfiles(data || []);
      });
    return () => { alive = false; };
  }, [user, lang]);

  useEffect(() => {
    if (!supabase || !user) { setMyFollowersCount(0); return undefined; }
    let alive = true;
    supabase.from('user_follows').select('follower_id', { count: 'exact', head: true }).eq('following_id', user.id)
      .then(({ count, error: countError }) => {
        if (!alive) return;
        if (countError) setError(`${tx('loadError')}: ${countError.message}`);
        setMyFollowersCount(count || 0);
      });
    return () => { alive = false; };
  }, [user, lang]);

  useEffect(() => {
    if (!supabase || (page !== 'community' && page !== 'profile')) return undefined;
    let alive = true;
    setPeopleLoading(true);
    setPublicProfile(null);
    async function loadSocialPage() {
      try {
        let directoryQuery = supabase.from('public_profile_directory').select('*');
        if (page === 'community') {
          if (user?.id) directoryQuery = directoryQuery.neq('id', user.id);
          if (peopleQuery.trim()) directoryQuery = directoryQuery.ilike('display_name', `%${peopleQuery.trim()}%`);
          directoryQuery = directoryQuery.order('created_at', { ascending: false }).limit(60);
        } else {
          if (!profileTargetId) { if (alive) setPublicProfile(null); return; }
          directoryQuery = directoryQuery.eq('id', profileTargetId).limit(1);
        }
        let activityQuery = supabase.from('public_community_activity').select('*');
        if (page === 'profile' && profileTargetId) activityQuery = activityQuery.eq('user_id', profileTargetId);
        activityQuery = activityQuery.order('created_at', { ascending: false }).limit(100);
        const sharedListQuery = page === 'profile' && profileTargetId
          ? supabase.from('public_shared_watchlists').select('*').eq('user_id', profileTargetId)
          : Promise.resolve({ data: [], error: null });
        const [directoryResult, followsResult, activityResult, sharedListResult] = await Promise.all([
          directoryQuery,
          user ? supabase.from('user_follows').select('following_id').eq('follower_id', user.id) : Promise.resolve({ data: [], error: null }),
          activityQuery,
          sharedListQuery,
        ]);
        if (directoryResult.error) throw directoryResult.error;
        if (followsResult.error) throw followsResult.error;
        if (activityResult.error) throw activityResult.error;
        if (sharedListResult.error) throw sharedListResult.error;
        if (!alive) return;
        let rows = directoryResult.data || [];
        const followedIds = (followsResult.data || []).map((row) => row.following_id);
        if (page === 'community' && followedIds.length) {
          let followedQuery = supabase.from('public_profile_directory').select('*').in('id', followedIds);
          if (peopleQuery.trim()) followedQuery = followedQuery.ilike('display_name', `%${peopleQuery.trim()}%`);
          const followedProfiles = await followedQuery;
          if (followedProfiles.error) throw followedProfiles.error;
          rows = [...new Map([...rows, ...(followedProfiles.data || [])].map((row) => [row.id, row])).values()];
        }
        if (page === 'community') setPeople(rows);
        else setPublicProfile(rows[0] || null);
        setFollowingPeople(followedIds);
        if (page === 'community') setCommunityActivity(activityResult.data || []);
        else setPublicProfileActivity(activityResult.data || []);
        setPublicSharedWatchlist(sharedListResult.data || []);
      } catch (cause) {
        if (alive) setError(`${tx('loadError')}: ${cause.message}`);
      } finally {
        if (alive) setPeopleLoading(false);
      }
    }
    loadSocialPage();
    return () => { alive = false; };
  }, [page, profileTargetId, peopleQuery, user, lang]);

  useEffect(() => {
    if (!supabase || page !== 'calendar') return undefined;
    let alive = true;
    setCalendarLoading(true);
    const today = new Date().toISOString().slice(0, 10);
    supabase.from('episodes').select('id,anime_id,season_number,episode_number,title,title_ar,title_en,air_date')
      .gte('air_date', today).not('air_date', 'is', null).order('air_date', { ascending: true }).order('season_number').order('episode_number').limit(200)
      .then(({ data, error: calendarError }) => {
        if (!alive) return;
        if (calendarError) setError(`${tx('loadError')}: ${calendarError.message}`);
        setUpcomingEpisodes(data || []);
      }).finally(() => { if (alive) setCalendarLoading(false); });
    return () => { alive = false; };
  }, [page, lang]);

  useEffect(() => {
    if (!supabase || !user || !watchlist.length) {
      if (!user || !watchlist.length) setFollowUpdates([]);
      return undefined;
    }
    let alive = true;
    async function loadFollowUpdates() {
      try {
        const { data: followedRows, error: listError } = await supabase.from('watchlist').select('anime_id,created_at').eq('user_id', user.id);
        if (listError) throw listError;
        const followedIds = (followedRows || []).map((item) => item.anime_id);
        if (!followedIds.length) { if (alive) setFollowUpdates([]); return; }
        const { data: latestEpisodes, error: updatesError } = await supabase.from('episodes')
          .select('id,anime_id,season_number,episode_number,title_ar,title_en,air_date')
          .in('anime_id', followedIds).not('air_date', 'is', null).lte('air_date', new Date().toISOString().slice(0, 10)).order('air_date', { ascending: false }).limit(100);
        if (updatesError) throw updatesError;
        const followedAt = new Map((followedRows || []).map((item) => [item.anime_id, String(item.created_at || '').slice(0, 10)]));
        if (alive) setFollowUpdates((latestEpisodes || []).filter((episode) => episode.air_date >= (followedAt.get(episode.anime_id) || '')).slice(0, 8));
      } catch (cause) {
        if (alive) setError(`${tx('loadError')}: ${cause.message}`);
      }
    }
    loadFollowUpdates();
    return () => { alive = false; };
  }, [user, watchlist, lang]);

  useEffect(() => {
    try {
      setNotificationSeenIds(user ? JSON.parse(localStorage.getItem(`senpai-notifications-seen-ids:${user.id}`) || '[]') : []);
    } catch {
      setNotificationSeenIds([]);
    }
    setNotificationsOpen(false);
  }, [user]);

  useEffect(() => { loadData(); }, [loadData]);
  useEffect(() => { setVisibleCount(48); }, [query, genre, page, sort, statusFilter, yearFilter, lang]);

  const genres = useMemo(() => [tx('all'), ...new Set(anime.flatMap((item) => item.genres || []).map((item) => genreLabel(item, lang)))], [anime, lang]);
  const visibleAnime = useMemo(() => {
    let result = anime.filter((item) => {
      const itemGenres = (item.genres || []).map((value) => genreLabel(value, lang));
      const matchesText = `${animeTitle(item, lang)} ${item.title || ''} ${item.title_en || ''} ${item.title_ar || ''} ${item.original_title || ''} ${itemGenres.join(' ')}`.toLowerCase().includes(query.toLowerCase());
      const matchesStatus = statusFilter === 'all' || (page === 'list' ? watchlistStatuses[item.id] === statusFilter : item.status === statusFilter);
      const matchesYear = !yearFilter || Number(item.year) === Number(yearFilter);
      return (genre === tx('all') || itemGenres.includes(genre)) && matchesText && matchesStatus && matchesYear;
    });
    if (page === 'list') result = result.filter((item) => watchlist.includes(item.id));
    if (sort === 'year') result = [...result].sort((a, b) => (b.year || 0) - (a.year || 0));
    else result = [...result].sort((a, b) => Number(b.featured) - Number(a.featured) || new Date(b.created_at) - new Date(a.created_at));
    return result;
  }, [anime, genre, query, page, sort, watchlist, watchlistStatuses, statusFilter, yearFilter, lang]);
  const featured = anime.find((item) => item.featured) || anime[0];
  const savedAnime = useMemo(() => anime.filter((item) => watchlist.includes(item.id)), [anime, watchlist]);
  const progressItems = useMemo(() => progress.map((entry) => ({ entry, item: anime.find((title) => title.id === entry.anime_id) })).filter((row) => row.item), [anime, progress]);
  const ratingCount = myRatings.length;
  const ownRankProfile = { ...mySocialProfile, followers_count: myFollowersCount, completed_count: profile?.share_watchlist ? Object.values(watchlistStatuses).filter((status) => status === 'completed').length : 0, ratings_count: profile?.share_ratings ? ratingCount : 0 };
  const unreadNotifications = useMemo(() => user ? followUpdates.filter((episode) => !notificationSeenIds.includes(episode.id)).length : 0, [followUpdates, notificationSeenIds, user]);

  function toggleNotifications() {
    const opening = !notificationsOpen;
    setNotificationsOpen(opening);
    if (opening && user) {
      const seenIds = [...new Set([...notificationSeenIds, ...followUpdates.map((episode) => episode.id)])];
      localStorage.setItem(`senpai-notifications-seen-ids:${user.id}`, JSON.stringify(seenIds));
      setNotificationSeenIds(seenIds);
    }
  }

  function openAccount() {
    navigateTo('account');
    if (!user) { setAuthMode('signin'); setAuthEmail(''); setAuthOpen(true); }
  }

  function openSettings() {
    navigateTo('settings');
  }

  function beginReport(target) {
    setReportTarget(target || null);
    navigateTo('contact');
  }

  async function submitReport(report) {
    if (!user || !supabase) throw new Error(tx('contactSignIn'));
    const { error: reportError } = await supabase.from('content_reports').insert({
      reporter_id: user.id,
      category: report.category,
      target_user_id: report.target_user_id,
      anime_id: report.anime_id,
      message: report.message,
    });
    if (reportError) throw reportError;
    notify(tx('reportSent'));
  }

  async function shareTitle(item) {
    const url = `${window.location.origin}/anime/${encodeURIComponent(item.slug)}`;
    const title = animeTitle(item, lang);
    try {
      if (navigator.share) await navigator.share({ title, text: title, url });
      else { await navigator.clipboard.writeText(url); notify(tx('linkCopied')); }
    } catch (cause) {
      if (cause?.name === 'AbortError') return;
      try { await navigator.clipboard.writeText(url); notify(tx('linkCopied')); }
      catch { setError(tx('shareFailed')); }
    }
  }

  function navigateTo(nextPage) {
    setPage(nextPage); setProfileTargetId(null); setAnimeSlug(null); setPublicProfile(null); setSelected(null); setPlayerEpisode(null); setMobileMenu(false); setSearchOpen(false); setGenre(tx('all')); setStatusFilter('all'); setYearFilter(''); setNotificationsOpen(false);
    window.history.pushState(null, '', nextPage === 'home' ? '/' : `/${nextPage}`);
  }

  function openPublicProfile(profileId) {
    setProfileTargetId(profileId);
    setAnimeSlug(null);
    setPublicProfile(null);
    setSelected(null);
    setPage('profile');
    setMobileMenu(false);
    setSearchOpen(false);
    window.history.pushState(null, '', `/profile/${profileId}`);
  }

  function changeLanguage(nextLanguage) {
    setLang(nextLanguage);
    setGenre(nextLanguage === 'ar' ? 'الكل' : 'All');
  }

  async function saveProfileName(name) {
    const nextName = String(name || '').trim();
    if (!user || !supabase) return false;
    if (nextName.length < 2) { setError(tx('invalidName')); return false; }
    setProfileSaving(true); setError('');
    try {
      const { data, error: profileError } = await supabase.from('profiles').update({ display_name: nextName }).eq('id', user.id).select('id,display_name,avatar_url,role,is_profile_public,share_watchlist,share_activity,share_ratings').single();
      if (profileError) throw profileError;
      setProfile(data);
      setMySocialProfile((current) => current ? { ...current, display_name: nextName } : current);
      setPublicProfile((current) => current?.id === user.id ? { ...current, display_name: nextName } : current);
      notify(tx('profileSaved')); return true;
    } catch (cause) {
      setError(`${tx('saveError')}: ${cause.message}`); return false;
    } finally { setProfileSaving(false); }
  }

  async function savePrivacySetting(field, value) {
    const allowedFields = ['is_profile_public', 'share_watchlist', 'share_activity', 'share_ratings'];
    if (!user || !supabase || !allowedFields.includes(field)) return false;
    setProfileSaving(true); setError('');
    try {
      const { data, error: profileError } = await supabase.from('profiles').update({ [field]: Boolean(value) }).eq('id', user.id)
        .select('id,display_name,avatar_url,role,is_profile_public,share_watchlist,share_activity,share_ratings').single();
      if (profileError) throw profileError;
      setProfile(data);
      setMySocialProfile((current) => current ? { ...current, [field]: Boolean(value) } : current);
      notify(tx('privacySaved'));
      return true;
    } catch (cause) {
      setError(`${tx('saveError')}: ${cause.message}`);
      return false;
    } finally { setProfileSaving(false); }
  }

  async function uploadProfileAvatar(file) {
    const allowedTypes = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' };
    if (!user || !supabase || !file) return;
    if (!allowedTypes[file.type] || file.size > 2 * 1024 * 1024) {
      setError(tx('avatarUploadError')); return;
    }
    setAvatarUploading(true); setError('');
    const bucket = supabase.storage.from('profile-avatars');
    const path = `${user.id}/${crypto.randomUUID()}.${allowedTypes[file.type]}`;
    try {
      const { error: uploadError } = await bucket.upload(path, file, { upsert: false, contentType: file.type, cacheControl: '3600' });
      if (uploadError) throw uploadError;
      const avatarUrl = bucket.getPublicUrl(path).data.publicUrl;
      const { data, error: profileError } = await supabase.from('profiles').update({ avatar_url: avatarUrl }).eq('id', user.id).select('id,display_name,avatar_url,role,is_profile_public,share_watchlist,share_activity,share_ratings').single();
      if (profileError) { await bucket.remove([path]); throw profileError; }
      setProfile(data);
      setMySocialProfile((current) => current ? { ...current, avatar_url: avatarUrl } : current);
      setPublicProfile((current) => current?.id === user.id ? { ...current, avatar_url: avatarUrl } : current);
      const marker = '/storage/v1/object/public/profile-avatars/';
      if (profile?.avatar_url?.includes(marker)) {
        const oldPath = profile.avatar_url.split(marker)[1].split('?')[0];
        if (oldPath.startsWith(`${user.id}/`) && oldPath !== path) {
          try { await bucket.remove([oldPath]); } catch { /* The new profile photo is already saved. */ }
        }
      }
      notify(tx('photoUpdated'));
    } catch (cause) {
      setError(`${tx('photoUploadFailed')}: ${cause.message}`);
    } finally { setAvatarUploading(false); }
  }

  async function submitAuth(event) {
    event.preventDefault(); setError('');
    const form = new FormData(event.currentTarget); const email = authEmail.trim(); const password = String(form.get('password')); const displayName = String(form.get('displayName') || '').trim();
    if (authMode === 'reset') {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
      if (resetError) { setError(resetError.message); return; }
      setAuthOpen(false); notify(lang === 'ar' ? 'أرسلنا رابط تغيير كلمة المرور إلى بريدك.' : 'Password reset link sent to your email.'); return;
    }
    if (authMode === 'update') {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) { setError(updateError.message); return; }
      setAuthOpen(false); notify(lang === 'ar' ? 'تم تغيير كلمة المرور.' : 'Password updated.'); return;
    }
    const result = authMode === 'signup'
      ? await supabase.auth.signUp({ email, password, options: { data: { display_name: displayName }, emailRedirectTo: window.location.origin } })
      : await supabase.auth.signInWithPassword({ email, password });
    if (result.error) { setError(result.error.message); return; }
    if (authMode === 'signup' && !result.data.session) { notify(lang === 'ar' ? 'افحص بريدك واضغط رابط التأكيد، ثم ارجع لتسجيل الدخول.' : 'Check your email, confirm your account, then sign in.'); setAuthOpen(false); return; }
    setAuthOpen(false); notify(authMode === 'signup' ? (lang === 'ar' ? 'تم إنشاء الحساب.' : 'Account created.') : (lang === 'ar' ? 'تم تسجيل الدخول.' : 'Signed in.'));
  }

  async function signOut() {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError(signOutError.message); else { navigateTo('home'); notify(lang === 'ar' ? 'تم تسجيل الخروج.' : 'Signed out.'); }
  }

  async function toggleWatchlist(item) {
    if (!user) { setAuthMode('signin'); setAuthOpen(true); return; }
    const exists = watchlist.includes(item.id);
    const result = exists
      ? await supabase.from('watchlist').delete().eq('user_id', user.id).eq('anime_id', item.id)
      : await supabase.from('watchlist').insert({ user_id: user.id, anime_id: item.id, status: 'planned' });
    if (result.error) { setError(result.error.message); return; }
    setWatchlist((current) => exists ? current.filter((id) => id !== item.id) : [...current, item.id]);
    setWatchlistStatuses((current) => {
      if (exists) { const next = { ...current }; delete next[item.id]; return next; }
      return { ...current, [item.id]: 'planned' };
    });
    notify(exists ? (lang === 'ar' ? 'أزلنا هذا الأنمي من متابعتك.' : 'You unfollowed this anime.') : (lang === 'ar' ? 'بدأت متابعة هذا الأنمي.' : 'You are now following this anime.'));
  }

  async function setAnimeWatchStatus(item, status) {
    if (!user) { setAuthMode('signin'); setAuthEmail(''); setAuthOpen(true); return; }
    const exists = watchlist.includes(item.id);
    const result = exists
      ? await supabase.from('watchlist').update({ status }).eq('user_id', user.id).eq('anime_id', item.id)
      : await supabase.from('watchlist').insert({ user_id: user.id, anime_id: item.id, status });
    if (result.error) { setError(result.error.message); return; }
    if (!exists) setWatchlist((current) => [...current, item.id]);
    setWatchlistStatuses((current) => ({ ...current, [item.id]: status }));
    notify(tx('watchStatusSaved'));
  }

  async function togglePersonFollow(person) {
    if (!user) { setAuthMode('signin'); setAuthEmail(''); setAuthOpen(true); return; }
    if (!person?.id || person.id === user.id || !supabase) return;
    const isFollowing = followingPeople.includes(person.id);
    setSocialBusyId(person.id);
    const result = isFollowing
      ? await supabase.from('user_follows').delete().eq('follower_id', user.id).eq('following_id', person.id)
      : await supabase.from('user_follows').insert({ follower_id: user.id, following_id: person.id });
    if (result.error) {
      setError(result.error.message);
      setSocialBusyId('');
      return;
    }
    setFollowingPeople((current) => isFollowing ? current.filter((id) => id !== person.id) : [...current, person.id]);
    const countDelta = isFollowing ? -1 : 1;
    const updateCount = (item) => item?.id === person.id ? { ...item, followers_count: Math.max(0, Number(item.followers_count || 0) + countDelta) } : item;
    setPeople((current) => current.map(updateCount));
    setPublicProfile((current) => updateCount(current));
    if (mySocialProfile?.id === user.id) setMySocialProfile((current) => ({ ...current, following_count: Math.max(0, Number(current.following_count || 0) + countDelta) }));
    notify(isFollowing ? tx('personUnfollowed') : tx('personFollowed'));
    setSocialBusyId('');
  }

  async function blockPerson(person) {
    if (!user) { setAuthMode('signin'); setAuthEmail(''); setAuthOpen(true); return; }
    if (!person?.id || person.id === user.id || !supabase) return;
    setSocialBusyId(person.id);
    const { error: blockError } = await supabase.from('user_blocks').insert({ blocker_id: user.id, blocked_id: person.id });
    if (blockError) { setError(blockError.message); setSocialBusyId(''); return; }
    const { error: followError } = await supabase.from('user_follows').delete().eq('follower_id', user.id).eq('following_id', person.id);
    if (followError) setError(followError.message);
    setFollowingPeople((current) => current.filter((id) => id !== person.id));
    setPeople((current) => current.filter((item) => item.id !== person.id));
    setPublicProfile((current) => current?.id === person.id ? null : current);
    setCommunityActivity((current) => current.filter((entry) => entry.user_id !== person.id));
    setPublicProfileActivity((current) => current.filter((entry) => entry.user_id !== person.id));
    setBlockedProfiles((current) => [{ id: person.id, display_name: person.display_name, avatar_url: person.avatar_url, created_at: new Date().toISOString() }, ...current]);
    notify(tx('userBlocked'));
    setSocialBusyId('');
  }

  async function unblockPerson(personId) {
    if (!user || !supabase) return;
    const { error: unblockError } = await supabase.from('user_blocks').delete().eq('blocker_id', user.id).eq('blocked_id', personId);
    if (unblockError) { setError(unblockError.message); return; }
    setBlockedProfiles((current) => current.filter((item) => item.id !== personId));
    notify(tx('userUnblocked'));
  }

  async function rateAnime(item, score) {
    if (!user) { setAuthMode('signin'); setAuthOpen(true); return; }
    const { error: ratingError } = await supabase.from('ratings').upsert({ user_id: user.id, anime_id: item.id, score, updated_at: new Date().toISOString() }, { onConflict: 'user_id,anime_id' });
    if (ratingError) { setError(ratingError.message); return; }
    const previousRating = myRatings.find((rating) => rating.anime_id === item.id);
    const oldSummary = ratings.find((rating) => rating.anime_id === item.id);
    const oldCount = Number(oldSummary?.rating_count || 0);
    const nextCount = oldCount + (previousRating ? 0 : 1);
    const nextAverage = nextCount ? ((Number(oldSummary?.average_score || 0) * oldCount) - Number(previousRating?.score || 0) + score) / nextCount : score;
    setRatings((current) => [...current.filter((rating) => rating.anime_id !== item.id), { anime_id: item.id, average_score: nextAverage, rating_count: nextCount }]);
    setMyRatings((current) => [...current.filter((rating) => rating.anime_id !== item.id), { anime_id: item.id, score, user_id: user.id }]);
    notify(lang === 'ar' ? 'حُفظ تقييمك.' : 'Your rating was saved.');
  }

  async function openTitle(item, updateRoute = true) {
    if (updateRoute) {
      setPage('anime'); setAnimeSlug(item.slug); setProfileTargetId(null); setPublicProfile(null); setMobileMenu(false); setSearchOpen(false);
      window.history.pushState(null, '', `/anime/${encodeURIComponent(item.slug)}`);
    }
    setSelected(item); setEpisodes([]); setError(''); setEpisodesLoading(Boolean(item.tmdb_id));
    const loadEpisodes = () => supabase.from('episodes').select('*').eq('anime_id', item.id).order('season_number').order('episode_number');
    let result = await loadEpisodes();
    if (!result.error && item.tmdb_id) {
      const syncedAt = item.episodes_synced_at ? new Date(item.episodes_synced_at).getTime() : 0;
      if (!result.data?.length || Date.now() - syncedAt > 12 * 60 * 60 * 1000) {
        try {
          const response = await fetch('/api/tmdb-sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'episodes', animeId: item.id }) });
          if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || `HTTP ${response.status}`); }
          result = await loadEpisodes();
        } catch (cause) { setError(`${lang === 'ar' ? 'تعذر تحديث بيانات الحلقات' : 'Could not refresh episode details'}: ${cause.message}`); }
      }
    }
    if (result.error) setError(result.error.message); else setEpisodes(result.data || []);
    setEpisodesLoading(false);
  }

  useEffect(() => {
    if (page !== 'anime' || !animeSlug || !anime.length) {
      if (page !== 'anime' && selected) { setSelected(null); setPlayerEpisode(null); }
      return;
    }
    const item = anime.find((entry) => entry.slug === animeSlug);
    if (item && selected?.id !== item.id) openTitle(item, false);
  }, [page, animeSlug, anime]);

  function closeTitle() {
    setSelected(null); setPlayerEpisode(null); setAnimeSlug(null);
    navigateTo('home');
  }

  async function saveProgress(position, episode = playerEpisode) {
    if (!user || !selected || !episode) return;
    const payload = { user_id: user.id, anime_id: selected.id, episode_number: episode.episode_number, position_seconds: Math.floor(position), updated_at: new Date().toISOString() };
    const { error: progressError } = await supabase.from('watch_progress').upsert(payload, { onConflict: 'user_id,anime_id' });
    if (!progressError) setProgress((current) => [payload, ...current.filter((entry) => entry.anime_id !== selected.id)]);
    else setError(progressError.message);
  }

  function handleVideoTime(event) {
    const now = Date.now();
    if (now - progressSavedAt.current > 15000) { progressSavedAt.current = now; saveProgress(event.currentTarget.currentTime); }
  }

  if (!isSupabaseConfigured) return <SetupScreen lang={lang} onLanguageChange={setLang} />;

  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
      <a className="brand" href="#home" onClick={(event) => { event.preventDefault(); navigateTo('home'); }}><span className="brand-mark">✦</span><span>{lang === 'ar' ? 'سِنباي' : 'Senpai'}<span className="pink">.</span></span></a>
      <div className="side-heading">{tx('nav')}</div>
      <button className={`side-link ${page === 'home' ? 'active' : ''}`} onClick={() => navigateTo('home')}>⌂ <span>{tx('home')}</span></button>
      <button className={`side-link ${page === 'list' ? 'active' : ''}`} onClick={() => navigateTo('list')}>♡ <span>{tx('watchlist')}</span><small>{watchlist.length}</small></button>
      <button className={`side-link ${page === 'community' ? 'active' : ''}`} onClick={() => navigateTo('community')}>♧ <span>{tx('community')}</span></button>
      <button className={`side-link ${page === 'calendar' ? 'active' : ''}`} onClick={() => navigateTo('calendar')}>▦ <span>{tx('calendar')}</span></button>
      <button className={`side-link ${page === 'account' ? 'active' : ''}`} onClick={openAccount}>♙ <span>{tx('accountNav')}</span></button>
      <button className={`side-link ${page === 'settings' ? 'active' : ''}`} onClick={openSettings}>⚙ <span>{tx('settings')}</span></button>
      {profile?.role === 'admin' && <button className="side-link admin-link" onClick={() => setAdminOpen(true)}>＋ <span>{tx('manage')}</span></button>}
      <div className="side-heading">{tx('genres')}</div>
      <div className="genre-links">{genres.slice(1).map((item) => <button key={item} className={genre === item ? 'selected' : ''} onClick={() => { setGenre(item); setPage('home'); setMobileMenu(false); setSearchOpen(false); }}>{item}</button>)}</div>
      <div className="side-note"><strong>{tx('safeTitle')}</strong><span>{tx('safeBody')}</span></div>
    </aside>
    <main className="main-content">
      <header className="topbar">
        <button className="menu-button" aria-label={tx('menu')} onClick={() => setMobileMenu((open) => !open)}>☰</button>
        <nav><button className={page === 'home' ? 'active' : ''} onClick={() => navigateTo('home')}>{tx('home')}</button><button className={page === 'list' ? 'active' : ''} onClick={() => navigateTo('list')}>{tx('watchlist')}</button><button className={page === 'calendar' ? 'active' : ''} onClick={() => navigateTo('calendar')}>{tx('calendar')}</button><button className={page === 'community' ? 'active' : ''} onClick={() => navigateTo('community')}>{tx('community')}</button><button className={page === 'account' ? 'active' : ''} onClick={openAccount}>{tx('accountNav')}</button></nav>
        <div className="top-tools"><div className={`search-field ${searchOpen ? 'search-open' : ''}`}>
            <button className="search-toggle" type="button" aria-label={tx('search')} aria-expanded={searchOpen} onClick={() => { if (window.matchMedia('(max-width: 820px)').matches) setSearchOpen((open) => !open); else searchInputRef.current?.focus(); }}><span aria-hidden="true">⌕</span></button>
            <input ref={searchInputRef} aria-label={tx('search')} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { setSearchOpen(false); event.currentTarget.blur(); } }} placeholder={tx('search')} />
          </div>
          <button className={`settings-button ${page === 'settings' ? 'active' : ''}`} type="button" title={tx('settings')} aria-label={tx('settings')} onClick={openSettings}>⚙</button>
          <button className="notifications-button" type="button" aria-label={tx('notifications')} aria-expanded={notificationsOpen} disabled={!user} onClick={toggleNotifications}>🔔{unreadNotifications > 0 && <span>{unreadNotifications > 9 ? '9+' : unreadNotifications}</span>}</button>
          {profile?.role === 'admin' && <button className="admin-icon" title={tx('manage')} onClick={() => setAdminOpen(true)}>＋</button>}
          {user ? <div className="user-controls"><span className="user-name">{profile?.display_name || user.email}</span><button className="user-avatar" title={tx('accountNav')} aria-label={tx('accountNav')} onClick={openAccount}>{profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : (profile?.display_name || user.email || 'س').slice(0, 1)}</button></div> : <button className="login-button" onClick={() => { setAuthMode('signin'); setAuthEmail(''); setError(''); setAuthOpen(true); }}>{tx('login')}</button>}
        </div>
      </header>
      {notificationsOpen && user && <NotificationsPanel updates={followUpdates} anime={anime} lang={lang} onOpenAnime={openTitle} onClose={() => setNotificationsOpen(false)} />}
      <div className="content-wrap">
        {error && <div className="alert" role="alert"><span>{error}</span><button onClick={() => setError('')}>{tx('close')}</button></div>}
        {page === 'home' && <section className={`hero ${featured ? 'hero-featured' : 'hero-welcome'}`} style={featured?.poster_path ? { '--hero-image': `url("${posterUrl(featured.poster_path)}")` } : undefined}>
          <div className="hero-shade">
            <span className="eyebrow">{featured ? (featured.featured ? tx('featured') : tx('fromLibrary')) : tx('bannerEyebrow')}</span>
            <h1>{featured ? animeTitle(featured, lang) : tx('bannerTitle')}</h1>
            <p>{featured ? (animeDescription(featured, lang) || tx('discover')) : tx('bannerBody')}</p>
            {featured ? <><div className="hero-meta">{(featured.genres || []).slice(0, 3).map((item) => genreLabel(item, lang)).join(' · ')} <span>{featured.year || '—'}</span><span>{featured.episode_count || '—'} {tx('episode')}</span></div><div className="hero-actions"><button className="primary-button" onClick={() => openTitle(featured)}>{tx('details')}</button><button className="secondary-button" onClick={() => toggleWatchlist(featured)}>{watchlist.includes(featured.id) ? tx('inWatchlist') : tx('addWatchlist')}</button></div></> : <div className="hero-actions"><button className="primary-button" onClick={() => document.getElementById('library-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{tx('bannerBrowse')}</button><button className="secondary-button" onClick={openAccount}>{user ? tx('accountNav') : tx('signup')}</button></div>}
          </div>
          {!featured && <div className="hero-art" aria-hidden="true"><span className="hero-art-ring" /><span className="hero-art-spark">✦</span><span className="hero-art-word">SENPAI</span></div>}
        </section>}
        {(page === 'account' || page === 'settings') && <AccountPage user={user} profile={profile} focusSettings={page === 'settings'} blockedProfiles={blockedProfiles} onUnblock={unblockPerson} savedAnime={savedAnime} watchlistStatuses={watchlistStatuses} onSetAnimeStatus={setAnimeWatchStatus} progressItems={progressItems} followUpdates={followUpdates} ratingCount={ratingCount} lang={lang} rankLabel={tx(communityRankKey(ownRankProfile))} onLanguageChange={changeLanguage} onSaveProfile={saveProfileName} onSavePrivacy={savePrivacySetting} onUploadAvatar={uploadProfileAvatar} onOpenAnime={openTitle} onShowWatchlist={() => navigateTo('list')} onOpenPublicProfile={() => user && openPublicProfile(user.id)} onRequestPasswordReset={() => { setAuthMode('reset'); setAuthEmail(user?.email || ''); setError(''); setAuthOpen(true); }} onSignIn={() => { setAuthMode('signin'); setAuthEmail(''); setError(''); setAuthOpen(true); }} onSignOut={signOut} profileSaving={profileSaving} avatarUploading={avatarUploading} />}
        {page === 'community' && <CommunityPage profiles={people} followingIds={followingPeople} activity={communityActivity} busyId={socialBusyId} loading={peopleLoading} query={peopleQuery} lang={lang} user={user} anime={anime} onQueryChange={setPeopleQuery} onFollow={togglePersonFollow} onReport={(person) => beginReport({ category: 'user_report', targetUserId: person.id, targetName: person.display_name })} onBlock={blockPerson} onOpenProfile={openPublicProfile} onOpenAnime={openTitle} onSignIn={() => { setAuthMode('signin'); setAuthEmail(''); setError(''); setAuthOpen(true); }} />}
        {page === 'profile' && <PublicProfilePage profile={publicProfile} sharedWatchlist={publicSharedWatchlist} activity={publicProfileActivity} anime={anime} ownProfileId={user?.id} followed={Boolean(publicProfile && followingPeople.includes(publicProfile.id))} busy={socialBusyId === publicProfile?.id} loading={peopleLoading} lang={lang} onFollow={togglePersonFollow} onReport={(person) => beginReport({ category: 'user_report', targetUserId: person.id, targetName: person.display_name })} onBlock={blockPerson} onOpenProfile={openPublicProfile} onOpenAnime={openTitle} onBack={() => navigateTo('community')} />}
        {page === 'calendar' && <CalendarPage episodes={upcomingEpisodes} anime={anime} loading={calendarLoading} lang={lang} onOpenAnime={openTitle} />}
        {['about', 'privacy', 'terms', 'contact'].includes(page) && <InfoPage page={page} lang={lang} user={user} reportTarget={reportTarget} onSignIn={() => { setAuthMode('signin'); setAuthEmail(''); setError(''); setAuthOpen(true); }} onSubmitReport={submitReport} onOpenContact={() => { setReportTarget(null); navigateTo('contact'); }} />}
        {page === 'anime' && !selected && <div className="empty-state">{loading ? tx('loadingLibrary') : tx('titleNotFound')}</div>}
        {(page === 'home' || page === 'list') && <>
          <div className="genre-chips"><button className={genre === tx('all') ? 'on' : ''} onClick={() => setGenre(tx('all'))}>{tx('all')}</button>{genres.slice(1).map((item) => <button key={item} className={genre === item ? 'on' : ''} onClick={() => setGenre(item)}>{item}</button>)}</div>
          <section className="section-block" id="library-section"><div className="section-header"><div><span className="eyebrow">{page === 'list' ? tx('account') : tx('discover')}</span><h2>{page === 'list' ? tx('watchlist') : tx('animeLibrary')}</h2></div><label className="sort-select">{tx('sort')}<select value={sort} onChange={(event) => setSort(event.target.value)}><option value="newest">{tx('newest')}</option><option value="year">{tx('releaseYear')}</option></select></label></div>
            <div className="library-filters"><label>{tx('status')}<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">{tx('all')}</option>{page === 'list' ? <><option value="planned">{tx('statusPlanned')}</option><option value="watching">{tx('statusWatching')}</option><option value="completed">{tx('statusCompleted')}</option><option value="on_hold">{tx('statusOnHold')}</option><option value="dropped">{tx('statusDropped')}</option></> : <><option value="ongoing">{tx('ongoing')}</option><option value="completed">{tx('ended')}</option><option value="upcoming">{tx('upcoming')}</option></>}</select></label><label>{tx('releaseYear')}<input type="number" min="1900" max="2200" value={yearFilter} onChange={(event) => setYearFilter(event.target.value)} placeholder={tx('anyYear')} /></label></div>
            {page === 'list' && !user ? <div className="empty-state account-list-gate"><p>{tx('accountSignInBody')}</p><button className="primary-button" onClick={() => { setAuthMode('signin'); setAuthEmail(''); setAuthOpen(true); }}>{tx('signin')}</button></div> : loading ? <AnimeSkeletonGrid /> : visibleAnime.length ? <><div className="anime-grid">{visibleAnime.slice(0, visibleCount).map((item) => <AnimeCard key={item.id} item={item} ratings={ratings} onOpen={openTitle} onSave={toggleWatchlist} saved={watchlist.includes(item.id)} status={watchlistStatuses[item.id]} onStatusChange={(nextStatus) => setAnimeWatchStatus(item, nextStatus)} lang={lang} />)}</div>{visibleAnime.length > visibleCount && <div className="load-more-wrap"><button className="secondary-button" onClick={() => setVisibleCount((count) => count + 48)}>{tx('loadMore')}</button></div>}</> : <div className="empty-state">{query ? tx('noSearchResults') : page === 'list' ? tx('emptyList') : tx('emptyCatalog')}</div>}
          </section>
        </>}
        {progress.length > 0 && page === 'home' && <section className="section-block"><div className="section-header"><div><span className="eyebrow">{tx('savedForYou')}</span><h2>{tx('continueWatching')}</h2></div></div><div className="progress-list">{progress.slice(0, 6).map((entry) => { const item = anime.find((title) => title.id === entry.anime_id); return item ? <button key={entry.anime_id} className="progress-card" onClick={() => openTitle(item)}><span className="progress-poster" style={{ backgroundImage: posterUrl(item.poster_path) ? `url("${posterUrl(item.poster_path)}")` : PALETTE[1] }} /><span><strong>{animeTitle(item, lang)}</strong><small>{tx('episode')} {entry.episode_number} · {lang === 'ar' ? 'عند' : 'at'} {Math.floor(entry.position_seconds / 60)} {tx('minute')}</small></span></button> : null; })}</div></section>}
        <footer className="site-footer"><span>© {new Date().getFullYear()} {lang === 'ar' ? 'سِنباي' : 'Senpai'}</span><span>{tx('rightsFooter')}</span><nav className="footer-links"><button type="button" onClick={() => navigateTo('about')}>{tx('about')}</button><button type="button" onClick={() => navigateTo('privacy')}>{tx('privacy')}</button><button type="button" onClick={() => navigateTo('terms')}>{tx('terms')}</button><button type="button" onClick={() => { setReportTarget(null); navigateTo('contact'); }}>{tx('contact')}</button></nav><details className="tmdb-about"><summary>{lang === 'ar' ? 'المصادر' : 'Credits'}</summary><a className="tmdb-credit" href="https://www.themoviedb.org/" target="_blank" rel="noreferrer"><img className="tmdb-logo" src="https://www.themoviedb.org/assets/2/v4/logos/v2/blue_square_2-d537fb228cf3ded904ef09b136fe3fec72548ebc1fea3fbbd1ad9e36364db38b.svg" alt="TMDB" />{tx('tmdbAttribution')}</a></details></footer>
      </div>
    </main>

    {authOpen && <div className="overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAuthOpen(false); }}><section className="dialog auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-heading"><button className="close-button" onClick={() => setAuthOpen(false)} aria-label={tx('close')}>×</button><span className="eyebrow">{tx('accountTitle')}</span><h2 id="auth-heading">{authMode === 'signup' ? tx('signup') : authMode === 'reset' ? tx('reset') : authMode === 'update' ? tx('newPasswordTitle') : tx('signin')}</h2><p>{tx('authDescription')}</p><form onSubmit={submitAuth} className="stack-form">{authMode === 'signup' && <label>{tx('name')}<input name="displayName" autoComplete="name" required minLength="2" /></label>}{authMode !== 'update' && <label>{tx('email')}<input name="email" type="email" autoComplete="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} required /></label>}{authMode !== 'reset' && <label>{authMode === 'update' ? tx('passwordNew') : tx('password')}<input name="password" type="password" autoComplete={authMode === 'signup' || authMode === 'update' ? 'new-password' : 'current-password'} required={authMode !== 'reset'} minLength="8" /></label>}<button className="primary-button" type="submit">{authMode === 'signup' ? tx('submitSignup') : authMode === 'reset' ? tx('submitReset') : authMode === 'update' ? tx('submitPassword') : tx('submitSignin')}</button></form>{authMode === 'signin' && <div className="switch-auth"><button onClick={() => setAuthMode('reset')}>{tx('forgotPassword')}</button></div>}{authMode !== 'reset' && authMode !== 'update' && <div className="switch-auth">{authMode === 'signup' ? tx('haveAccount') : tx('newUser')} <button onClick={() => setAuthMode(authMode === 'signup' ? 'signin' : 'signup')}>{authMode === 'signup' ? tx('signin') : tx('createAccount')}</button></div>}{error && <p className="form-error">{error}</p>}</section></div>}

        {selected && !playerEpisode && <div className="overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeTitle(); }}><section className="dialog detail-dialog" role="dialog" aria-modal="true" aria-labelledby="detail-heading"><button className="close-button" onClick={closeTitle} aria-label={tx('close')}>×</button><div className="detail-layout"><div className="detail-poster" style={{ backgroundImage: posterUrl(selected.poster_path) ? `url("${posterUrl(selected.poster_path)}")` : PALETTE[0] }} /><div><span className="eyebrow">{(selected.genres || []).map((item) => genreLabel(item, lang)).join(' · ')}</span><h2 id="detail-heading">{animeTitle(selected, lang)}</h2>{selected.original_title && <div className="muted">{selected.original_title}</div>}<p>{animeDescription(selected, lang) || tx('noSynopsis')}</p><div className="detail-meta">{selected.year || '—'} · {selected.episode_count || 0} {tx('episode')} · {selected.status === 'completed' ? tx('ended') : selected.status === 'upcoming' ? tx('upcoming') : tx('ongoing')}</div><div className="detail-actions"><button className="secondary-button" onClick={() => toggleWatchlist(selected)}>{watchlist.includes(selected.id) ? tx('inWatchlist') : tx('addWatchlist')}</button><div className="stars" aria-label={lang === 'ar' ? 'تقييم من خمس نجوم' : 'Five star rating'}>{[1,2,3,4,5].map((score) => <button key={score} className={myRatings.find((rating) => rating.anime_id === selected.id)?.score >= score ? 'star on' : 'star'} onClick={() => rateAnime(selected, score)} aria-label={`${score} / 5`}>★</button>)}</div></div></div></div>
          <div className="detail-community-actions"><button className="secondary-button" type="button" onClick={() => shareTitle(selected)}>↗ {tx('share')}</button><button className="social-text-action" type="button" onClick={() => beginReport({ category: 'anime_report', animeId: selected.id, targetName: animeTitle(selected, lang) })}>{tx('reportAnime')}</button></div>
          <div className="episodes-heading"><h3>{lang === 'ar' ? 'الحلقات' : 'Episodes'}</h3>{episodesLoading ? <span className="muted">{tx('syncingEpisodes')}</span> : episodes.length === 0 && <span className="muted">{tx('noEpisodes')}</span>}</div><div className="episode-grid">{episodes.map((episode) => <button key={episode.id} className="episode-button" disabled={!episode.video_url} onClick={() => { setPlayerEpisode(episode); progressSavedAt.current = 0; }}>{episode.season_number > 0 ? `${tx('season')} ${episode.season_number} · ` : ''}{tx('episodeWord')} {episode.episode_number}{(lang === 'ar' ? episode.title_ar || episode.title : episode.title_en || episode.title) ? ` — ${lang === 'ar' ? episode.title_ar || episode.title : episode.title_en || episode.title}` : ''}{episode.air_date ? ` · ${episode.air_date}` : ''}</button>)}</div>
        </section></div>}

    {selected && playerEpisode && <div className="overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPlayerEpisode(null); }}><section className="dialog player-dialog" role="dialog" aria-modal="true" aria-labelledby="player-heading"><button className="close-button" onClick={() => setPlayerEpisode(null)} aria-label={tx('close')}>×</button><span className="eyebrow">{animeTitle(selected, lang)}</span><h2 id="player-heading">{tx('episodeWord')} {playerEpisode.episode_number}{playerEpisode.title ? ` — ${playerEpisode.title}` : ''}</h2>{playerEpisode.video_url ? (youtubeEmbedUrl(playerEpisode.video_url) ? <iframe className="video-embed" src={youtubeEmbedUrl(playerEpisode.video_url)} title={`${animeTitle(selected, lang)} · ${tx('episodeWord')} ${playerEpisode.episode_number}`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /> : <video className="video-player" controls autoPlay src={playerEpisode.video_url} onTimeUpdate={handleVideoTime} onEnded={(event) => saveProgress(event.currentTarget.duration || event.currentTarget.currentTime)} />) : <div className="video-placeholder">{tx('licensedVideo')}</div>}<p className="muted">{tx('rightsPlayer')}</p></section></div>}

    {adminOpen && profile?.role === 'admin' && <AdminPanel anime={anime} onClose={() => setAdminOpen(false)} onRefresh={loadData} notify={notify} lang={lang} />}
    {notice && <div className="toast" role="status">{notice}</div>}
  </div>;
}

function AnimeCard({ item, ratings, saved, status, onOpen, onSave, onStatusChange, lang }) {
  const summary = ratings.find((rating) => rating.anime_id === item.id);
  const average = Number(summary?.rating_count || 0) ? Number(summary.average_score).toFixed(1) : null;
  const poster = posterUrl(item.poster_path);
  const title = animeTitle(item, lang);
  const airingLabel = item.status === 'completed' ? t(lang, 'ended') : item.status === 'upcoming' ? t(lang, 'upcoming') : t(lang, 'ongoing');
  return <article className="anime-card"><button className="poster-button" onClick={() => onOpen(item)} aria-label={`${lang === 'ar' ? 'تفاصيل' : 'Details'} ${title}`}><div className="poster" style={{ backgroundImage: poster ? undefined : PALETTE[(title.length + (item.year || 0)) % PALETTE.length] }}>{poster && <img className="poster-art" src={poster} alt="" loading="lazy" decoding="async" />}<span className="poster-label">{airingLabel}</span>{average && <span className="poster-rating">★ {average}</span>}<span className="poster-title">{title}</span></div></button><div className="card-details"><button className="card-title" onClick={() => onOpen(item)}>{title}</button><button className={`save-small ${saved ? 'saved' : ''}`} onClick={() => onSave(item)} aria-label={t(lang, saved ? 'unfollowTitle' : 'followTitle')}>{saved ? '♥' : '♡'}</button><small>{item.genres?.slice(0, 2).map((itemGenre) => genreLabel(itemGenre, lang)).join(' · ') || (lang === 'ar' ? 'أنمي' : 'Anime')} · {item.year || '—'}</small>{saved && <select className="anime-status-select" value={status || 'planned'} aria-label={`${t(lang, 'status')} ${title}`} onChange={(event) => onStatusChange(event.target.value)}><option value="planned">{t(lang, 'statusPlanned')}</option><option value="watching">{t(lang, 'statusWatching')}</option><option value="completed">{t(lang, 'statusCompleted')}</option><option value="on_hold">{t(lang, 'statusOnHold')}</option><option value="dropped">{t(lang, 'statusDropped')}</option></select>}</div></article>;
}

function AnimeSkeletonGrid() {
  return <div className="anime-grid skeleton-grid" aria-busy="true">{Array.from({ length: 12 }, (_, index) => <div className="anime-skeleton" key={index}><div /><span /><small /></div>)}</div>;
}

function AdminPanel({ anime, onClose, onRefresh, notify, lang }) {
  const tx = (key) => t(lang, key);
  const [draft, setDraft] = useState({ title: '', title_en: '', original_title: '', description: '', description_en: '', year: '', genres: '', episode_count: '', status: 'ongoing', is_published: true, featured: false });
  const [editing, setEditing] = useState(null);
  const [poster, setPoster] = useState(null);
  const [busy, setBusy] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [tmdbMessage, setTmdbMessage] = useState('');
  const [adminQuery, setAdminQuery] = useState('');
  const [selectedTitleIds, setSelectedTitleIds] = useState([]);
  const [reports, setReports] = useState([]);
  const [reportsError, setReportsError] = useState('');
  const [episodeDraft, setEpisodeDraft] = useState({ anime_id: '', season_number: 1, episode_number: 1, title: '', video_url: '', is_published: false });
  const matchingAnime = anime.filter((item) => `${animeTitle(item, lang)} ${item.title || ''} ${item.title_en || ''} ${item.original_title || ''}`.toLowerCase().includes(adminQuery.toLowerCase()));
  const adminTitleRows = matchingAnime.slice(0, 100);
  const adminEpisodeOptions = matchingAnime.slice(0, 500);

  useEffect(() => {
    let alive = true;
    supabase.from('admin_content_reports').select('*').order('created_at', { ascending: false }).limit(100)
      .then(({ data, error: reportsLoadError }) => {
        if (!alive) return;
        if (reportsLoadError) setReportsError(reportsLoadError.message);
        else setReports(data || []);
      });
    return () => { alive = false; };
  }, []);

  async function updateReport(reportId, status) {
    const { error: updateError } = await supabase.from('content_reports').update({ status }).eq('id', reportId);
    if (updateError) setReportsError(updateError.message);
    else setReports((current) => current.map((report) => report.id === reportId ? { ...report, status } : report));
  }

  function toggleVisibleSelection() {
    const visibleIds = adminTitleRows.map((item) => item.id);
    const allVisibleSelected = visibleIds.length && visibleIds.every((id) => selectedTitleIds.includes(id));
    setSelectedTitleIds((current) => allVisibleSelected ? current.filter((id) => !visibleIds.includes(id)) : [...new Set([...current, ...visibleIds])]);
  }

  function edit(item) { setEditing(item.id); setPoster(null); setDraft({ title: item.title_ar || item.title || '', title_en: item.title_en || '', original_title: item.original_title || '', description: item.description_ar || item.description || '', description_en: item.description_en || '', year: item.year || '', genres: (item.genres || []).join(', '), episode_count: item.episode_count || '', status: item.status || 'ongoing', is_published: item.is_published, featured: item.featured }); }
  function reset() { setEditing(null); setPoster(null); setDraft({ title: '', title_en: '', original_title: '', description: '', description_en: '', year: '', genres: '', episode_count: '', status: 'ongoing', is_published: true, featured: false }); }

  async function saveAnime(event) {
    event.preventDefault(); setBusy(true); setAdminError('');
    const arabicTitle = draft.title.trim(); const englishTitle = draft.title_en.trim();
    const payload = { slug: editing ? anime.find((item) => item.id === editing)?.slug || slugify(arabicTitle || englishTitle) : slugify(arabicTitle || englishTitle), title: arabicTitle || englishTitle, title_ar: arabicTitle || null, title_en: englishTitle || null, original_title: draft.original_title.trim() || null, description: draft.description.trim() || draft.description_en.trim(), description_ar: draft.description.trim() || null, description_en: draft.description_en.trim() || null, year: draft.year ? Number(draft.year) : null, genres: draft.genres.split(/[,،|;]/).map((item) => item.trim()).filter(Boolean), episode_count: Number(draft.episode_count) || 0, status: draft.status, is_published: draft.is_published, featured: draft.featured };
    const write = editing
      ? supabase.from('anime').update(payload).eq('id', editing)
      : supabase.from('anime').insert(payload);
    const { data, error: saveError } = await write.select().single();
    if (saveError) { setAdminError(saveError.message); setBusy(false); return; }
    if (poster) {
      const extension = poster.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const path = `${data.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from('anime-posters').upload(path, poster, { upsert: true, contentType: poster.type, cacheControl: '3600' });
      if (uploadError) { setAdminError(`تم حفظ بيانات الأنمي لكن فشل رفع الغلاف: ${uploadError.message}`); setBusy(false); return; }
      const { error: posterError } = await supabase.from('anime').update({ poster_path: path }).eq('id', data.id);
      if (posterError) { setAdminError(posterError.message); setBusy(false); return; }
    }
    await onRefresh(); setBusy(false); reset(); notify(editing ? (lang === 'ar' ? 'تم تحديث العنوان.' : 'Title updated.') : (lang === 'ar' ? 'تمت إضافة العنوان.' : 'Title added.'));
  }

  async function deleteAnime(item) {
    if (!window.confirm(lang === 'ar' ? `حذف «${animeTitle(item, lang)}» وكل حلقاته؟` : `Delete “${animeTitle(item, lang)}” and all its episodes?`)) return;
    const { error: deleteError } = await supabase.from('anime').delete().eq('id', item.id);
    if (deleteError) setAdminError(deleteError.message); else { notify(lang === 'ar' ? 'تم حذف العنوان.' : 'Title deleted.'); await onRefresh(); }
  }

  async function bulkUpdateTitles(action) {
    const ids = selectedTitleIds.filter((id) => matchingAnime.some((item) => item.id === id));
    if (!ids.length) return;
    if (action === 'delete' && !window.confirm(lang === 'ar' ? `حذف ${ids.length} عنوانًا وحلقاتها؟` : `Delete ${ids.length} titles and their episodes?`)) return;
    setBusy(true); setAdminError('');
    const result = action === 'delete'
      ? await supabase.from('anime').delete().in('id', ids)
      : await supabase.from('anime').update({ is_published: action === 'publish' }).in('id', ids);
    if (result.error) setAdminError(result.error.message);
    else {
      setSelectedTitleIds([]);
      notify(tx('bulkDone'));
      await onRefresh();
    }
    setBusy(false);
  }

  async function saveEpisode(event) {
    event.preventDefault(); setBusy(true); setAdminError('');
    const videoUrl = episodeDraft.video_url.trim();
    if (videoUrl && !isSupportedVideoUrl(videoUrl)) { setAdminError(tx('invalidVideoLink')); setBusy(false); return; }
    const { error: episodeError } = await supabase.from('episodes').upsert({ ...episodeDraft, season_number: Number(episodeDraft.season_number), episode_number: Number(episodeDraft.episode_number), title: episodeDraft.title.trim(), video_url: videoUrl || null }, { onConflict: 'anime_id,season_number,episode_number' });
    if (episodeError) setAdminError(episodeError.message); else { notify(lang === 'ar' ? 'تم حفظ بيانات الحلقة.' : 'Episode saved.'); setEpisodeDraft((current) => ({ ...current, title: '', video_url: '', episode_number: Number(current.episode_number) + 1 })); }
    setBusy(false);
  }

  async function importFile(event) {
    const file = event.target.files?.[0]; if (!file) return;
    setBusy(true); setAdminError('');
    try {
      const content = await file.text();
      let rows;
      if (file.name.toLowerCase().endsWith('.json')) { const value = JSON.parse(content); rows = Array.isArray(value) ? value : (value.anime || value.titles || []); }
      else rows = parseCsv(content);
       if (!Array.isArray(rows) || !rows.length) throw new Error(lang === 'ar' ? 'الملف لا يحتوي عناوين.' : 'The file has no titles.');
      const unique = new Map();
      rows.forEach((row, index) => { const item = toAnimeRow(row, index); if (item) unique.set(item.slug, item); });
      const records = [...unique.values()];
       if (!records.length) throw new Error(lang === 'ar' ? 'لم نجد عمود title أو اسم في الملف.' : 'Could not find a title or name column.');
      for (let start = 0; start < records.length; start += 100) {
        const { error: importError } = await supabase.from('anime').upsert(records.slice(start, start + 100), { onConflict: 'slug' });
        if (importError) throw importError;
      }
       await onRefresh(); notify(lang === 'ar' ? `تم استيراد ${records.length} عنوانًا.` : `Imported ${records.length} titles.`);
     } catch (cause) { setAdminError(`${lang === 'ar' ? 'تعذر الاستيراد' : 'Import failed'}: ${cause.message}`); }
    finally { setBusy(false); event.target.value = ''; }
  }

  function downloadTemplate() {
    const data = 'title,original_title,genre,year,episodes,description\n"مدينة أوراق الخريف",Autumn Paper Town,دراما,2026,12,"تصل رسالة قديمة إلى مكتبة صغيرة وتغيّر حياة سكان الحي."';
    const url = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' })); const link = document.createElement('a'); link.href = url; link.download = 'senpai-catalog.csv'; link.click(); URL.revokeObjectURL(url);
  }

  async function syncTmdbCatalog() {
    setBusy(true); setAdminError(''); setTmdbMessage('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      let imported = 0; let finalBody = null;
      for (let batch = 0; batch < 5; batch += 1) {
        const response = await fetch('/api/tmdb-sync', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ action: 'catalog' }) });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
        imported += Number(body.imported || 0); finalBody = body;
        setTmdbMessage(`${lang === 'ar' ? 'تم استيراد' : 'Imported'} ${imported} · ${body.done ? tx('tmdbCatalogDone') : `${lang === 'ar' ? 'الصفحة التالية' : 'Next page'} ${body.nextPage} / ${body.totalPages}`}`);
        if (body.done) break;
      }
      const message = finalBody?.done ? `${tx('tmdbCatalogDone')} (${finalBody.totalImported || imported})` : `${lang === 'ar' ? 'تمت إضافة' : 'Added'} ${imported} ${lang === 'ar' ? 'عنوانًا. اضغط مجددًا للمتابعة.' : 'titles. Click again to continue.'}`;
      setTmdbMessage(message); notify(message); await onRefresh();
    } catch (cause) { setAdminError(`${lang === 'ar' ? 'فشل استيراد TMDB' : 'TMDB import failed'}: ${cause.message}`); }
    finally { setBusy(false); }
  }

  return <div className="overlay admin-overlay"><section className="dialog admin-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-heading"><button className="close-button" onClick={onClose} aria-label={tx('close')}>×</button><span className="eyebrow">{tx('adminPermissions')}</span><h2 id="admin-heading">{tx('adminTitle')}</h2><p className="muted">{tx('adminDescription')}</p>
    <form className="admin-form" onSubmit={saveAnime}><div className="form-grid"><label>{lang === 'ar' ? 'اسم العرض بالعربية' : 'Arabic title'}<input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required={!draft.title_en} maxLength="180" /></label><label>{lang === 'ar' ? 'اسم العرض بالإنجليزية' : 'English title'}<input value={draft.title_en} onChange={(e) => setDraft({ ...draft, title_en: e.target.value })} required={!draft.title} maxLength="180" /></label><label>{tx('originalTitle')}<input value={draft.original_title} onChange={(e) => setDraft({ ...draft, original_title: e.target.value })} /></label><label>{tx('categories')}<input value={draft.genres} onChange={(e) => setDraft({ ...draft, genres: e.target.value })} placeholder={lang === 'ar' ? 'أكشن، مغامرة' : 'Action, Adventure'} /></label><label>{tx('releaseYear')}<input type="number" min="1900" max="2200" value={draft.year} onChange={(e) => setDraft({ ...draft, year: e.target.value })} /></label><label>{tx('episodeCount')}<input type="number" min="0" value={draft.episode_count} onChange={(e) => setDraft({ ...draft, episode_count: e.target.value })} /></label><label>{tx('status')}<select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}><option value="ongoing">{tx('ongoing')}</option><option value="completed">{tx('ended')}</option><option value="upcoming">{tx('upcoming')}</option></select></label><label className="wide">{lang === 'ar' ? 'النبذة بالعربية' : 'Arabic description'}<textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} rows="3" /></label><label className="wide">{lang === 'ar' ? 'النبذة بالإنجليزية' : 'English description'}<textarea value={draft.description_en} onChange={(e) => setDraft({ ...draft, description_en: e.target.value })} rows="3" /></label><label className="wide">{tx('poster')}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(e) => setPoster(e.target.files?.[0] || null)} /></label><label className="check"><input type="checkbox" checked={draft.is_published} onChange={(e) => setDraft({ ...draft, is_published: e.target.checked })} /> {tx('publishTitle')}</label><label className="check"><input type="checkbox" checked={draft.featured} onChange={(e) => setDraft({ ...draft, featured: e.target.checked })} /> {tx('featureTitle')}</label></div><div className="button-row"><button className="primary-button" disabled={busy}>{busy ? (lang === 'ar' ? 'جارٍ الحفظ…' : 'Saving…') : editing ? tx('saveChanges') : tx('addAnime')}</button>{editing && <button type="button" className="secondary-button" onClick={reset}>{tx('cancel')}</button>}</div></form>
    <div className="import-box"><div><strong>{tx('importTitle')}</strong><span>{tx('importHint')}</span></div><input type="file" accept=".csv,.json,text/csv,application/json" onChange={importFile} disabled={busy} /><button className="text-button" onClick={downloadTemplate} type="button">{tx('csvTemplate')}</button></div>
    <div className="tmdb-import-box"><div><strong>{tx('tmdbImport')}</strong><span>{tx('tmdbImportHint')}</span></div><button className="secondary-button" type="button" onClick={syncTmdbCatalog} disabled={busy}>{busy ? tx('tmdbImportBusy') : tx('tmdbImport')}</button>{tmdbMessage && <small>{tmdbMessage}</small>}</div>
    <details className="episode-admin report-admin"><summary>{tx('reportInbox')} ({reports.filter((item) => item.status === 'open').length})</summary>{reportsError && <p className="form-error">{reportsError}</p>}{reports.length ? <div className="admin-report-list">{reports.map((report) => <article className="admin-report-row" key={report.id}><div><strong>{report.category === 'user_report' ? `${tx('reportUser')}: ${report.target_name || '—'}` : report.category === 'anime_report' ? `${tx('reportAnime')}: ${lang === 'ar' ? report.title_ar || report.title : report.title_en || report.title || '—'}` : tx('contact')}</strong><small>{tx('reporter')}: {report.reporter_name || '—'} · {new Date(report.created_at).toLocaleDateString(lang === 'ar' ? 'ar-IQ' : 'en-US')}</small><p>{report.message}</p></div><select aria-label={tx('reportInbox')} value={report.status} onChange={(event) => updateReport(report.id, event.target.value)}><option value="open">{tx('reportStatusOpen')}</option><option value="reviewed">{tx('reportStatusReviewed')}</option><option value="closed">{tx('reportStatusClosed')}</option></select></article>)}</div> : <p className="muted">{tx('noReports')}</p>}</details>
    <details className="episode-admin"><summary>{tx('episodeAdmin')}</summary><form className="admin-form" onSubmit={saveEpisode}><div className="form-grid"><label className="wide">{tx('animeLibrary')}<input value={adminQuery} onChange={(e) => setAdminQuery(e.target.value)} placeholder={lang === 'ar' ? 'ابحث عن العنوان...' : 'Search titles...'} /><select value={episodeDraft.anime_id} onChange={(e) => setEpisodeDraft({ ...episodeDraft, anime_id: e.target.value })} required><option value="">{tx('selectAnime')}</option>{adminEpisodeOptions.map((item) => <option key={item.id} value={item.id}>{animeTitle(item, lang)}</option>)}</select></label><label>{tx('seasonNumber')}<input type="number" min="0" value={episodeDraft.season_number} onChange={(e) => setEpisodeDraft({ ...episodeDraft, season_number: e.target.value })} required /></label><label>{tx('episodeNumber')}<input type="number" min="1" value={episodeDraft.episode_number} onChange={(e) => setEpisodeDraft({ ...episodeDraft, episode_number: e.target.value })} required /></label><label className="wide">{tx('episodeTitle')}<input value={episodeDraft.title} onChange={(e) => setEpisodeDraft({ ...episodeDraft, title: e.target.value })} /></label><label className="wide">{tx('licensedVideoUrl')}<input type="url" value={episodeDraft.video_url} onChange={(e) => setEpisodeDraft({ ...episodeDraft, video_url: e.target.value })} placeholder="https://youtu.be/... أو https://...mp4" /></label><label className="check"><input type="checkbox" checked={episodeDraft.is_published} onChange={(e) => setEpisodeDraft({ ...episodeDraft, is_published: e.target.checked })} /> {tx('publishEpisode')}</label></div><button className="secondary-button" disabled={busy}>{tx('saveEpisode')}</button></form></details>
    {adminError && <div className="form-error">{adminError}</div>}
    <div className="admin-title-list"><strong>{tx('titleCount')} ({anime.length})</strong><input className="admin-search" value={adminQuery} onChange={(e) => setAdminQuery(e.target.value)} placeholder={lang === 'ar' ? 'ابحث في العناوين...' : 'Search titles...'} />
      <div className="bulk-toolbar"><span>{tx('bulkSelect')} · {selectedTitleIds.length}</span><button type="button" onClick={toggleVisibleSelection} disabled={!adminTitleRows.length || busy}>{tx('selectAll')}</button><button type="button" onClick={() => setSelectedTitleIds([])} disabled={!selectedTitleIds.length || busy}>{tx('clearSelection')}</button><button type="button" onClick={() => bulkUpdateTitles('publish')} disabled={!selectedTitleIds.length || busy}>{tx('publishSelected')}</button><button type="button" onClick={() => bulkUpdateTitles('unpublish')} disabled={!selectedTitleIds.length || busy}>{tx('unpublishSelected')}</button><button type="button" className="danger-button" onClick={() => bulkUpdateTitles('delete')} disabled={!selectedTitleIds.length || busy}>{tx('deleteSelected')}</button></div>
      {adminTitleRows.length ? adminTitleRows.map((item) => <div className="admin-row" key={item.id}><label className="admin-select"><input type="checkbox" checked={selectedTitleIds.includes(item.id)} onChange={() => setSelectedTitleIds((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])} aria-label={`${tx('bulkSelect')} ${animeTitle(item, lang)}`} /><span>{animeTitle(item, lang)}<small>{item.is_published ? tx('published') : tx('draft')} · {item.year || '—'}</small></span></label><button onClick={() => edit(item)}>{tx('edit')}</button><button className="danger-button" onClick={() => deleteAnime(item)}>{tx('delete')}</button></div>) : <p className="muted">{tx('noAnime')}</p>}{matchingAnime.length > adminTitleRows.length && <small className="muted">{lang === 'ar' ? `نعرض أول 100 نتيجة من ${matchingAnime.length}.` : `Showing the first 100 of ${matchingAnime.length} matches.`}</small>}</div>
  </section></div>;
}

function SetupScreen({ lang, onLanguageChange }) {
  const tx = (key) => t(lang, key);
  return <main className="setup-screen"><div className="setup-card"><div className="setup-language"><select className="language-select" aria-label={lang === 'ar' ? 'لغة الموقع' : 'Site language'} value={lang} onChange={(event) => onLanguageChange(event.target.value)}><option value="ar">العربية</option><option value="en">English</option></select></div><a className="brand" href="#setup"><span className="brand-mark">✦</span><span>{lang === 'ar' ? 'سِنباي' : 'Senpai'}<span className="pink">.</span></span></a><span className="eyebrow">{tx('setupTag')}</span><h1>{tx('setupTitle')}</h1><p>{tx('setupBody')}</p><ol><li>{tx('setupStep1')}</li><li>{tx('setupStep2')}</li><li>{tx('setupStep3')}</li><li>{tx('setupStep4')}</li></ol><pre>VITE_SUPABASE_URL=https://…supabase.co<br />VITE_SUPABASE_PUBLISHABLE_KEY=…</pre><p className="setup-small">{tx('secretHint')}</p></div></main>;
}

createRoot(document.getElementById('root')).render(<App />);
