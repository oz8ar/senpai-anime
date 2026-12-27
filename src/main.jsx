import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { isSupabaseConfigured, supabase } from './supabase.js';
import './style.css';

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
  const title = String(importValue(row, ['title', 'name', 'اسم', 'اسم الانمي', 'اسم الأنمي'])).trim();
  if (!title) return null;
  const rawGenre = String(importValue(row, ['genre', 'category', 'التصنيف', 'النوع']) || 'مغامرة').trim();
  const genres = rawGenre.split(/[|;،]/).map((genre) => GENRE_MAP[genre.trim().toLowerCase()] || genre.trim()).filter(Boolean);
  const yearValue = Number(importValue(row, ['year', 'release_year', 'السنة', 'سنة الإصدار']));
  const episodeValue = Number(importValue(row, ['episodes', 'episode_count', 'عدد الحلقات', 'الحلقات']));
  return {
    slug: `${slugify(title)}-${yearValue || new Date().getFullYear()}`,
    title,
    original_title: String(importValue(row, ['original_title', 'japanese_title'])).trim() || null,
    description: String(importValue(row, ['description', 'synopsis', 'desc', 'الوصف', 'النبذة']) || '').trim(),
    year: yearValue >= 1900 && yearValue <= 2200 ? yearValue : null,
    genres,
    episode_count: Number.isInteger(episodeValue) && episodeValue >= 0 ? episodeValue : 0,
    status: 'ongoing',
    is_published: true,
  };
}

function App() {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [anime, setAnime] = useState([]);
  const [watchlist, setWatchlist] = useState([]);
  const [progress, setProgress] = useState([]);
  const [ratings, setRatings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('الكل');
  const [page, setPage] = useState('home');
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('signin');
  const [selected, setSelected] = useState(null);
  const [episodes, setEpisodes] = useState([]);
  const [playerEpisode, setPlayerEpisode] = useState(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [sort, setSort] = useState('newest');
  const progressSavedAt = useRef(0);

  const notify = useCallback((message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3200);
  }, []);

  const loadData = useCallback(async () => {
    if (!supabase) return;
    setLoading(true); setError('');
    const { data: titles, error: titleError } = await supabase.from('anime').select('*').order('created_at', { ascending: false });
    if (titleError) { setError(`تعذر تحميل المكتبة: ${titleError.message}`); setAnime([]); setLoading(false); return; }
    setAnime(titles || []);
    const { data: allRatings } = await supabase.from('ratings').select('user_id,anime_id,score');
    setRatings(allRatings || []);
    if (user) {
      const [listResult, progressResult] = await Promise.all([
        supabase.from('watchlist').select('anime_id').eq('user_id', user.id),
        supabase.from('watch_progress').select('*').eq('user_id', user.id).order('updated_at', { ascending: false }),
      ]);
      if (listResult.error || progressResult.error) setError(listResult.error?.message || progressResult.error?.message || 'تعذر تحميل بيانات الحساب.');
      setWatchlist((listResult.data || []).map((item) => item.anime_id));
      setProgress(progressResult.data || []);
    } else { setWatchlist([]); setProgress([]); }
    setLoading(false);
  }, [user]);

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
    supabase.from('profiles').select('id,display_name,avatar_url,role').eq('id', user.id).maybeSingle()
      .then(({ data, error: profileError }) => { if (profileError) setError(profileError.message); setProfile(data); });
  }, [user]);

  useEffect(() => { loadData(); }, [loadData]);

  const genres = useMemo(() => ['الكل', ...new Set(anime.flatMap((item) => item.genres || []))], [anime]);
  const visibleAnime = useMemo(() => {
    let result = anime.filter((item) => (genre === 'الكل' || item.genres?.includes(genre)) && `${item.title} ${item.original_title || ''} ${(item.genres || []).join(' ')}`.toLowerCase().includes(query.toLowerCase()));
    if (page === 'list') result = result.filter((item) => watchlist.includes(item.id));
    if (sort === 'year') result = [...result].sort((a, b) => (b.year || 0) - (a.year || 0));
    else result = [...result].sort((a, b) => Number(b.featured) - Number(a.featured) || new Date(b.created_at) - new Date(a.created_at));
    return result;
  }, [anime, genre, query, page, sort, watchlist]);
  const featured = anime.find((item) => item.featured) || anime[0];

  async function submitAuth(event) {
    event.preventDefault(); setError('');
    const form = new FormData(event.currentTarget); const email = String(form.get('email')).trim(); const password = String(form.get('password')); const displayName = String(form.get('displayName') || '').trim();
    if (authMode === 'reset') {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
      if (resetError) { setError(resetError.message); return; }
      setAuthOpen(false); notify('أرسلنا رابط تغيير كلمة المرور إلى بريدك.'); return;
    }
    if (authMode === 'update') {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) { setError(updateError.message); return; }
      setAuthOpen(false); notify('تم تغيير كلمة المرور.'); return;
    }
    const result = authMode === 'signup'
      ? await supabase.auth.signUp({ email, password, options: { data: { display_name: displayName }, emailRedirectTo: window.location.origin } })
      : await supabase.auth.signInWithPassword({ email, password });
    if (result.error) { setError(result.error.message); return; }
    if (authMode === 'signup' && !result.data.session) { notify('افحص بريدك واضغط رابط التأكيد، ثم ارجع لتسجيل الدخول.'); setAuthOpen(false); return; }
    setAuthOpen(false); notify(authMode === 'signup' ? 'تم إنشاء الحساب.' : 'تم تسجيل الدخول.');
  }

  async function signOut() {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError(signOutError.message); else { setPage('home'); notify('تم تسجيل الخروج.'); }
  }

  async function toggleWatchlist(item) {
    if (!user) { setAuthMode('signin'); setAuthOpen(true); return; }
    const exists = watchlist.includes(item.id);
    const result = exists
      ? await supabase.from('watchlist').delete().eq('user_id', user.id).eq('anime_id', item.id)
      : await supabase.from('watchlist').insert({ user_id: user.id, anime_id: item.id });
    if (result.error) { setError(result.error.message); return; }
    setWatchlist((current) => exists ? current.filter((id) => id !== item.id) : [...current, item.id]);
    notify(exists ? 'حذفنا العنوان من قائمتك.' : 'أضفنا العنوان إلى قائمتك.');
  }

  async function rateAnime(item, score) {
    if (!user) { setAuthMode('signin'); setAuthOpen(true); return; }
    const { error: ratingError } = await supabase.from('ratings').upsert({ user_id: user.id, anime_id: item.id, score, updated_at: new Date().toISOString() }, { onConflict: 'user_id,anime_id' });
    if (ratingError) { setError(ratingError.message); return; }
    setRatings((current) => [...current.filter((rating) => rating.anime_id !== item.id || rating.user_id !== user.id), { anime_id: item.id, score, user_id: user.id }]);
    notify('حُفظ تقييمك.');
  }

  async function openTitle(item) {
    setSelected(item); setEpisodes([]); setError('');
    const { data, error: episodeError } = await supabase.from('episodes').select('*').eq('anime_id', item.id).order('episode_number');
    if (episodeError) setError(episodeError.message); else setEpisodes(data || []);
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

  if (!isSupabaseConfigured) return <SetupScreen />;

  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
      <a className="brand" href="#home" onClick={() => { setPage('home'); setMobileMenu(false); }}><span className="brand-mark">✦</span><span>سِنباي<span className="pink">.</span></span></a>
      <div className="side-heading">التنقل</div>
      <button className={`side-link ${page === 'home' ? 'active' : ''}`} onClick={() => { setPage('home'); setMobileMenu(false); }}>⌂ <span>الرئيسية</span></button>
      <button className={`side-link ${page === 'list' ? 'active' : ''}`} onClick={() => { setPage('list'); setMobileMenu(false); }}>♡ <span>قائمتي</span><small>{watchlist.length}</small></button>
      {profile?.role === 'admin' && <button className="side-link admin-link" onClick={() => setAdminOpen(true)}>＋ <span>إدارة المحتوى</span></button>}
      <div className="side-heading">التصنيفات</div>
      <div className="genre-links">{genres.slice(1).map((item) => <button key={item} className={genre === item ? 'selected' : ''} onClick={() => { setGenre(item); setPage('home'); setMobileMenu(false); }}>{item}</button>)}</div>
      <div className="side-note"><strong>مساحة آمنة لعشاق الأنمي</strong><span>أضف عناوينك ومصادرك المرخّصة من لوحة الإدارة.</span></div>
    </aside>
    <main className="main-content">
      <header className="topbar">
        <button className="menu-button" aria-label="القائمة" onClick={() => setMobileMenu((open) => !open)}>☰</button>
        <nav><button className={page === 'home' ? 'active' : ''} onClick={() => setPage('home')}>الرئيسية</button><button onClick={() => setPage('home')}>المكتبة</button><button className={page === 'list' ? 'active' : ''} onClick={() => setPage('list')}>قائمتي</button></nav>
        <div className="top-tools"><label className="search-field"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث عن أنمي..." /></label>
          {profile?.role === 'admin' && <button className="admin-icon" title="إدارة المحتوى" onClick={() => setAdminOpen(true)}>＋</button>}
          {user ? <div className="user-controls"><span className="user-name">{profile?.display_name || user.email}</span><button className="user-avatar" title="تسجيل الخروج" onClick={signOut}>{(profile?.display_name || user.email || 'س').slice(0, 1)}</button></div> : <button className="login-button" onClick={() => { setAuthMode('signin'); setAuthOpen(true); }}>دخول / حساب جديد</button>}
        </div>
      </header>
      <div className="content-wrap">
        {error && <div className="alert" role="alert"><span>{error}</span><button onClick={() => setError('')}>إغلاق</button></div>}
        {page === 'home' && featured && <section className="hero" style={{ '--hero-image': featured.poster_path ? `url("${posterUrl(featured.poster_path)}")` : PALETTE[0] }}>
          <div className="hero-shade"><span className="eyebrow">{featured.featured ? 'اختيار الإدارة' : 'من المكتبة'}</span><h1>{featured.title}</h1><p>{featured.description || 'اكتشف هذا العنوان وتعرّف على تفاصيله وحلقاته.'}</p><div className="hero-meta">{(featured.genres || []).slice(0, 3).join(' · ')} <span>{featured.year || '—'}</span><span>{featured.episode_count || '—'} حلقة</span></div><div className="hero-actions"><button className="primary-button" onClick={() => openTitle(featured)}>عرض التفاصيل</button><button className="secondary-button" onClick={() => toggleWatchlist(featured)}>{watchlist.includes(featured.id) ? '✓ في قائمتي' : '＋ قائمتي'}</button></div></div>
        </section>}
        <div className="genre-chips"><button className={genre === 'الكل' ? 'on' : ''} onClick={() => setGenre('الكل')}>الكل</button>{genres.slice(1).map((item) => <button key={item} className={genre === item ? 'on' : ''} onClick={() => setGenre(item)}>{item}</button>)}</div>
        <section className="section-block"><div className="section-header"><div><span className="eyebrow">{page === 'list' ? 'حسابك' : 'اكتشف عالمك'}</span><h2>{page === 'list' ? 'قائمتي' : 'مكتبة الأنمي'}</h2></div><label className="sort-select">الترتيب<select value={sort} onChange={(event) => setSort(event.target.value)}><option value="newest">الأحدث</option><option value="year">سنة الإصدار</option></select></label></div>
          {loading ? <div className="empty-state">جارٍ تحميل المكتبة…</div> : visibleAnime.length ? <div className="anime-grid">{visibleAnime.map((item) => <AnimeCard key={item.id} item={item} ratings={ratings} onOpen={openTitle} onSave={toggleWatchlist} saved={watchlist.includes(item.id)} />)}</div> : <div className="empty-state">{page === 'list' ? 'قائمتك فارغة. افتح عنوانًا واضغط «قائمتي» لإضافته.' : 'لا توجد عناوين منشورة بعد. سجّل دخول حساب المدير وأضف محتواك من لوحة الإدارة.'}</div>}
        </section>
        {progress.length > 0 && page === 'home' && <section className="section-block"><div className="section-header"><div><span className="eyebrow">محفوظ في حسابك</span><h2>تابع المشاهدة</h2></div></div><div className="progress-list">{progress.slice(0, 6).map((entry) => { const item = anime.find((title) => title.id === entry.anime_id); return item ? <button key={entry.anime_id} className="progress-card" onClick={() => openTitle(item)}><span className="progress-poster" style={{ backgroundImage: posterUrl(item.poster_path) ? `url("${posterUrl(item.poster_path)}")` : PALETTE[1] }} /><span><strong>{item.title}</strong><small>الحلقة {entry.episode_number} · عند {Math.floor(entry.position_seconds / 60)} دقيقة</small></span></button> : null; })}</div></section>}
        <footer className="site-footer"><span>© {new Date().getFullYear()} سِنباي</span><span>المشاهدة متاحة فقط للمحتوى الذي تملك حق عرضه.</span></footer>
      </div>
    </main>

    {authOpen && <div className="overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAuthOpen(false); }}><section className="dialog auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-heading"><button className="close-button" onClick={() => setAuthOpen(false)} aria-label="إغلاق">×</button><span className="eyebrow">حساب سِنباي</span><h2 id="auth-heading">{authMode === 'signup' ? 'إنشاء حساب' : authMode === 'reset' ? 'استعادة كلمة المرور' : authMode === 'update' ? 'اختر كلمة مرور جديدة' : 'تسجيل الدخول'}</h2><p>قائمتك وتقدمك مرتبطان بحسابك ويمكن الوصول إليهما من أجهزتك.</p><form onSubmit={submitAuth} className="stack-form">{authMode === 'signup' && <label>الاسم<input name="displayName" autoComplete="name" required minLength="2" /></label>}{authMode !== 'update' && <label>البريد الإلكتروني<input name="email" type="email" autoComplete="email" required /></label>}{authMode !== 'reset' && <label>{authMode === 'update' ? 'كلمة المرور الجديدة' : 'كلمة المرور'}<input name="password" type="password" autoComplete={authMode === 'signup' || authMode === 'update' ? 'new-password' : 'current-password'} required={authMode !== 'reset'} minLength="8" /></label>}<button className="primary-button" type="submit">{authMode === 'signup' ? 'إنشاء الحساب' : authMode === 'reset' ? 'إرسال رابط الاستعادة' : authMode === 'update' ? 'حفظ كلمة المرور' : 'دخول'}</button></form>{authMode === 'signin' && <div className="switch-auth"><button onClick={() => setAuthMode('reset')}>نسيت كلمة المرور؟</button></div>}{authMode !== 'reset' && authMode !== 'update' && <div className="switch-auth">{authMode === 'signup' ? 'لديك حساب؟' : 'مستخدم جديد؟'} <button onClick={() => setAuthMode(authMode === 'signup' ? 'signin' : 'signup')}>{authMode === 'signup' ? 'تسجيل الدخول' : 'إنشاء حساب'}</button></div>}{error && <p className="form-error">{error}</p>}</section></div>}

    {selected && !playerEpisode && <div className="overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}><section className="dialog detail-dialog" role="dialog" aria-modal="true" aria-labelledby="detail-heading"><button className="close-button" onClick={() => setSelected(null)} aria-label="إغلاق">×</button><div className="detail-layout"><div className="detail-poster" style={{ backgroundImage: posterUrl(selected.poster_path) ? `url("${posterUrl(selected.poster_path)}")` : PALETTE[0] }} /><div><span className="eyebrow">{(selected.genres || []).join(' · ')}</span><h2 id="detail-heading">{selected.title}</h2>{selected.original_title && <div className="muted">{selected.original_title}</div>}<p>{selected.description || 'لا توجد نبذة لهذا العنوان حتى الآن.'}</p><div className="detail-meta">{selected.year || '—'} · {selected.episode_count || 0} حلقة · {selected.status === 'completed' ? 'مكتمل' : selected.status === 'upcoming' ? 'قادم' : 'يعرض الآن'}</div><div className="detail-actions"><button className="secondary-button" onClick={() => toggleWatchlist(selected)}>{watchlist.includes(selected.id) ? '✓ في قائمتي' : '＋ قائمتي'}</button><div className="stars" aria-label="تقييم من خمس نجوم">{[1,2,3,4,5].map((score) => <button key={score} className={ratings.find((rating) => rating.user_id === user?.id && rating.anime_id === selected.id)?.score >= score ? 'star on' : 'star'} onClick={() => rateAnime(selected, score)} aria-label={`تقييم ${score} من 5`}>★</button>)}</div></div></div></div>
          <div className="episodes-heading"><h3>الحلقات</h3>{episodes.length === 0 && <span className="muted">لا توجد حلقات منشورة لهذا العنوان.</span>}</div><div className="episode-grid">{episodes.map((episode) => <button key={episode.id} className="episode-button" disabled={!episode.video_url} onClick={() => { setPlayerEpisode(episode); progressSavedAt.current = 0; }}>▶ الحلقة {episode.episode_number}{episode.title ? ` — ${episode.title}` : ''}</button>)}</div>
        </section></div>}

    {selected && playerEpisode && <div className="overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPlayerEpisode(null); }}><section className="dialog player-dialog" role="dialog" aria-modal="true" aria-labelledby="player-heading"><button className="close-button" onClick={() => setPlayerEpisode(null)} aria-label="إغلاق">×</button><span className="eyebrow">{selected.title}</span><h2 id="player-heading">الحلقة {playerEpisode.episode_number}{playerEpisode.title ? ` — ${playerEpisode.title}` : ''}</h2>{playerEpisode.video_url ? <video className="video-player" controls autoPlay src={playerEpisode.video_url} onTimeUpdate={handleVideoTime} onEnded={(event) => saveProgress(event.currentTarget.duration || event.currentTarget.currentTime)} /> : <div className="video-placeholder">أضف رابط فيديو مرخّص لهذه الحلقة من لوحة الإدارة.</div>}<p className="muted">استخدم فقط مصادر بث تملك حق نشرها. تقدم المشاهدة يحفظ في حساب المستخدم.</p></section></div>}

    {adminOpen && profile?.role === 'admin' && <AdminPanel anime={anime} onClose={() => setAdminOpen(false)} onRefresh={loadData} notify={notify} />}
    {notice && <div className="toast" role="status">{notice}</div>}
    <SpeedInsights />
  </div>;
}

function AnimeCard({ item, ratings, saved, onOpen, onSave }) {
  const scores = ratings.filter((rating) => rating.anime_id === item.id).map((rating) => rating.score);
  const average = scores.length ? (scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(1) : null;
  const poster = posterUrl(item.poster_path);
  return <article className="anime-card"><button className="poster-button" onClick={() => onOpen(item)} aria-label={`تفاصيل ${item.title}`}><div className="poster" style={{ backgroundImage: poster ? `url("${poster}")` : PALETTE[(item.title.length + (item.year || 0)) % PALETTE.length] }}><span className="poster-label">{item.status === 'completed' ? 'مكتمل' : item.status === 'upcoming' ? 'قادم' : 'يعرض الآن'}</span>{average && <span className="poster-rating">★ {average}</span>}<span className="poster-title">{item.title}</span></div></button><div className="card-details"><button className="card-title" onClick={() => onOpen(item)}>{item.title}</button><button className={`save-small ${saved ? 'saved' : ''}`} onClick={() => onSave(item)} aria-label={saved ? 'إزالة من قائمتي' : 'أضف لقائمتي'}>{saved ? '♥' : '♡'}</button><small>{item.genres?.slice(0, 2).join(' · ') || 'أنمي'} · {item.year || '—'}</small></div></article>;
}

function AdminPanel({ anime, onClose, onRefresh, notify }) {
  const [draft, setDraft] = useState({ title: '', original_title: '', description: '', year: '', genres: '', episode_count: '', status: 'ongoing', is_published: true, featured: false });
  const [editing, setEditing] = useState(null);
  const [poster, setPoster] = useState(null);
  const [busy, setBusy] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [episodeDraft, setEpisodeDraft] = useState({ anime_id: '', episode_number: 1, title: '', video_url: '', is_published: false });

  function edit(item) { setEditing(item.id); setPoster(null); setDraft({ title: item.title, original_title: item.original_title || '', description: item.description || '', year: item.year || '', genres: (item.genres || []).join(', '), episode_count: item.episode_count || '', status: item.status || 'ongoing', is_published: item.is_published, featured: item.featured }); }
  function reset() { setEditing(null); setPoster(null); setDraft({ title: '', original_title: '', description: '', year: '', genres: '', episode_count: '', status: 'ongoing', is_published: true, featured: false }); }

  async function saveAnime(event) {
    event.preventDefault(); setBusy(true); setAdminError('');
    const payload = { slug: slugify(draft.title), title: draft.title.trim(), original_title: draft.original_title.trim() || null, description: draft.description.trim(), year: draft.year ? Number(draft.year) : null, genres: draft.genres.split(/[,،|;]/).map((item) => item.trim()).filter(Boolean), episode_count: Number(draft.episode_count) || 0, status: draft.status, is_published: draft.is_published, featured: draft.featured };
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
    await onRefresh(); setBusy(false); reset(); notify(editing ? 'تم تحديث العنوان.' : 'تمت إضافة العنوان.');
  }

  async function deleteAnime(item) {
    if (!window.confirm(`حذف «${item.title}» وكل حلقاته؟`)) return;
    const { error: deleteError } = await supabase.from('anime').delete().eq('id', item.id);
    if (deleteError) setAdminError(deleteError.message); else { notify('تم حذف العنوان.'); await onRefresh(); }
  }

  async function saveEpisode(event) {
    event.preventDefault(); setBusy(true); setAdminError('');
    const { error: episodeError } = await supabase.from('episodes').upsert({ ...episodeDraft, episode_number: Number(episodeDraft.episode_number), title: episodeDraft.title.trim(), video_url: episodeDraft.video_url.trim() || null }, { onConflict: 'anime_id,episode_number' });
    if (episodeError) setAdminError(episodeError.message); else { notify('تم حفظ بيانات الحلقة.'); setEpisodeDraft((current) => ({ ...current, title: '', video_url: '', episode_number: Number(current.episode_number) + 1 })); }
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
      if (!Array.isArray(rows) || !rows.length) throw new Error('الملف لا يحتوي عناوين.');
      const unique = new Map();
      rows.forEach((row, index) => { const item = toAnimeRow(row, index); if (item) unique.set(item.slug, item); });
      const records = [...unique.values()];
      if (!records.length) throw new Error('لم نجد عمود title أو اسم في الملف.');
      for (let start = 0; start < records.length; start += 100) {
        const { error: importError } = await supabase.from('anime').upsert(records.slice(start, start + 100), { onConflict: 'slug' });
        if (importError) throw importError;
      }
      await onRefresh(); notify(`تم استيراد ${records.length} عنوانًا.`);
    } catch (cause) { setAdminError(`تعذر الاستيراد: ${cause.message}`); }
    finally { setBusy(false); event.target.value = ''; }
  }

  function downloadTemplate() {
    const data = 'title,original_title,genre,year,episodes,description\n"مدينة أوراق الخريف",Autumn Paper Town,دراما,2026,12,"تصل رسالة قديمة إلى مكتبة صغيرة وتغيّر حياة سكان الحي."';
    const url = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' })); const link = document.createElement('a'); link.href = url; link.download = 'senpai-catalog.csv'; link.click(); URL.revokeObjectURL(url);
  }

  return <div className="overlay admin-overlay"><section className="dialog admin-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-heading"><button className="close-button" onClick={onClose} aria-label="إغلاق">×</button><span className="eyebrow">صلاحيات المدير</span><h2 id="admin-heading">إدارة مكتبة الأنمي</h2><p className="muted">أضف عناوينك، حدّد النشر، واربط الحلقات بمصادر بث تملك حق استخدامها.</p>
    <form className="admin-form" onSubmit={saveAnime}><div className="form-grid"><label>اسم العرض<input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required maxLength="180" /></label><label>الاسم الأصلي<input value={draft.original_title} onChange={(e) => setDraft({ ...draft, original_title: e.target.value })} /></label><label>التصنيفات<input value={draft.genres} onChange={(e) => setDraft({ ...draft, genres: e.target.value })} placeholder="أكشن، مغامرة" /></label><label>سنة الإصدار<input type="number" min="1900" max="2200" value={draft.year} onChange={(e) => setDraft({ ...draft, year: e.target.value })} /></label><label>عدد الحلقات<input type="number" min="0" value={draft.episode_count} onChange={(e) => setDraft({ ...draft, episode_count: e.target.value })} /></label><label>الحالة<select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}><option value="ongoing">يعرض الآن</option><option value="completed">مكتمل</option><option value="upcoming">قادم</option></select></label><label className="wide">نبذة<textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} rows="3" /></label><label className="wide">غلاف<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(e) => setPoster(e.target.files?.[0] || null)} /></label><label className="check"><input type="checkbox" checked={draft.is_published} onChange={(e) => setDraft({ ...draft, is_published: e.target.checked })} /> نشر العنوان</label><label className="check"><input type="checkbox" checked={draft.featured} onChange={(e) => setDraft({ ...draft, featured: e.target.checked })} /> إظهاره في الواجهة</label></div><div className="button-row"><button className="primary-button" disabled={busy}>{busy ? 'جارٍ الحفظ…' : editing ? 'حفظ التعديلات' : 'إضافة الأنمي'}</button>{editing && <button type="button" className="secondary-button" onClick={reset}>إلغاء التعديل</button>}</div></form>
    <div className="import-box"><div><strong>استيراد مكتبة دفعة واحدة</strong><span>CSV أو JSON، ويدعم الأعمدة العربية والإنجليزية.</span></div><input type="file" accept=".csv,.json,text/csv,application/json" onChange={importFile} disabled={busy} /><button className="text-button" onClick={downloadTemplate} type="button">تنزيل نموذج CSV</button></div>
    <details className="episode-admin"><summary>إضافة / تحديث حلقة</summary><form className="admin-form" onSubmit={saveEpisode}><div className="form-grid"><label className="wide">الأنمي<select value={episodeDraft.anime_id} onChange={(e) => setEpisodeDraft({ ...episodeDraft, anime_id: e.target.value })} required><option value="">اختر العنوان</option>{anime.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label>رقم الحلقة<input type="number" min="1" value={episodeDraft.episode_number} onChange={(e) => setEpisodeDraft({ ...episodeDraft, episode_number: e.target.value })} required /></label><label>اسم الحلقة<input value={episodeDraft.title} onChange={(e) => setEpisodeDraft({ ...episodeDraft, title: e.target.value })} /></label><label className="wide">رابط فيديو MP4 مرخّص<input type="url" value={episodeDraft.video_url} onChange={(e) => setEpisodeDraft({ ...episodeDraft, video_url: e.target.value })} placeholder="https://..." /></label><label className="check"><input type="checkbox" checked={episodeDraft.is_published} onChange={(e) => setEpisodeDraft({ ...episodeDraft, is_published: e.target.checked })} /> نشر الحلقة</label></div><button className="secondary-button" disabled={busy}>حفظ الحلقة</button></form></details>
    {adminError && <div className="form-error">{adminError}</div>}
    <div className="admin-title-list"><strong>العناوين ({anime.length})</strong>{anime.length ? anime.map((item) => <div className="admin-row" key={item.id}><span>{item.title}<small>{item.is_published ? 'منشور' : 'مسودة'} · {item.year || '—'}</small></span><button onClick={() => edit(item)}>تعديل</button><button className="danger-button" onClick={() => deleteAnime(item)}>حذف</button></div>) : <p className="muted">لا توجد عناوين بعد.</p>}</div>
  </section></div>;
}

function SetupScreen() {
  return <main className="setup-screen"><div className="setup-card"><a className="brand" href="#setup"><span className="brand-mark">✦</span><span>سِنباي<span className="pink">.</span></span></a><span className="eyebrow">إعداد المشروع</span><h1>اربط قاعدة البيانات لبدء الموقع</h1><p>هذه نسخة النشر: الحسابات والمكتبة تعمل عبر Supabase. أضف قيم مشروعك محليًا ثم أدخل القيم نفسها في إعدادات Vercel.</p><ol><li>أنشئ مشروع Supabase.</li><li>نفّذ ملف <code>supabase/schema.sql</code> من SQL Editor.</li><li>انسخ رابط المشروع وPublishable key إلى <code>.env.local</code>.</li><li>أنشئ حسابك ثم عيّنه مديرًا باستخدام استعلام SQL الموجود في آخر الملف.</li></ol><pre>VITE_SUPABASE_URL=https://…supabase.co<br />VITE_SUPABASE_PUBLISHABLE_KEY=…</pre><p className="setup-small">لا تضع service_role أو أي مفتاح سري في واجهة المتصفح.</p></div></main>;
}

createRoot(document.getElementById('root')).render(<App />);
