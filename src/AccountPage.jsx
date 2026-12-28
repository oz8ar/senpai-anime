import React, { useEffect, useRef, useState } from 'react';
import { animeTitle, genreLabel, t } from './i18n.js';
import { supabase } from './supabase.js';

function posterUrl(path) {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  return supabase?.storage.from('anime-posters').getPublicUrl(path).data.publicUrl || '';
}

export default function AccountPage({
  user,
  profile,
  focusSettings = false,
  blockedProfiles = [],
  onUnblock,
  savedAnime,
  watchlistStatuses,
  onSetAnimeStatus,
  progressItems,
  followUpdates,
  ratingCount,
  lang,
  onLanguageChange,
  onSaveProfile,
  onSavePrivacy,
  onUploadAvatar,
  onOpenAnime,
  onShowWatchlist,
  onOpenPublicProfile,
  rankLabel,
  onRequestPasswordReset,
  onSignIn,
  onSignOut,
  profileSaving,
  avatarUploading,
}) {
  const tx = (key) => t(lang, key);
  const [displayName, setDisplayName] = useState(profile?.display_name || '');
  const avatarInputRef = useRef(null);
  const settingsPanelRef = useRef(null);

  useEffect(() => {
    setDisplayName(profile?.display_name || '');
  }, [profile?.display_name]);

  useEffect(() => {
    if (focusSettings && user) settingsPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focusSettings, user]);

  async function saveProfile(event) {
    event.preventDefault();
    const saved = await onSaveProfile(displayName);
    if (saved) setDisplayName(displayName.trim());
  }

  if (!user) {
    return (
      <section className="account-gate">
        <span className="account-gate-icon" aria-hidden="true">♙</span>
        <span className="eyebrow">{tx('accountTitle')}</span>
        <h1>{tx('accountSignInTitle')}</h1>
        <p>{tx('accountSignInBody')}</p>
        {focusSettings && <label className="account-language-row account-gate-language"><span><strong>{tx('siteLanguage')}</strong><small>{tx('languageDescription')}</small></span><select value={lang} onChange={(event) => onLanguageChange(event.target.value)}><option value="ar">العربية</option><option value="en">English</option></select></label>}
        <button className="primary-button" onClick={onSignIn}>{tx('signin')}</button>
      </section>
    );
  }

  const display = profile?.display_name || user.email || tx('accountTitle');
  const initial = display.trim().slice(0, 1).toLocaleUpperCase() || 'S';

  return (
    <div className="account-page">
      <header className="account-page-heading">
        <div>
          <span className="eyebrow">{tx('accountTitle')}</span>
          <h1>{tx('accountOverview')}</h1>
          <p>{tx('accountGreeting')}</p>
        </div>
      </header>

      <section className="account-profile-banner">
        <div className="account-profile-identity">
          <button className="account-avatar-large" type="button" aria-label={tx('changePhoto')} title={tx('changePhoto')} onClick={() => avatarInputRef.current?.click()} disabled={avatarUploading}>
            {profile?.avatar_url ? <img src={profile.avatar_url} alt="" /> : <span>{initial}</span>}
            <span className="account-avatar-edit" aria-hidden="true">{avatarUploading ? '…' : '✎'}</span>
          </button>
          <input ref={avatarInputRef} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => { const file = event.target.files?.[0]; if (file) onUploadAvatar(file); event.target.value = ''; }} />
          <div className="account-profile-copy">
            <div className="account-name-line">
              <h2>{display}</h2>
              <span className="account-role">{profile?.role === 'admin' ? tx('adminRole') : tx('memberRole')}</span>
              {profile?.role !== 'admin' && <span className="account-role social-rank">{rankLabel}</span>}
            </div>
            <p>{user.email}</p>
          </div>
        </div>
        <div className="account-banner-actions">
          <button className="secondary-button" onClick={onShowWatchlist}>{tx('watchlist')}</button>
          <button className="secondary-button" onClick={onOpenPublicProfile} disabled={!profile?.is_profile_public}>{tx('publicProfile')}</button>
          <button className="quiet-button" onClick={onSignOut}>{tx('signOut')}</button>
        </div>
      </section>

      <section className="account-stat-grid" aria-label={tx('accountStats')}>
        <article className="account-stat-card"><span className="account-stat-icon">♡</span><div><strong>{savedAnime.length}</strong><span>{tx('savedTitles')}</span></div></article>
        <article className="account-stat-card"><span className="account-stat-icon">◷</span><div><strong>{progressItems.length}</strong><span>{tx('inProgress')}</span></div></article>
        <article className="account-stat-card"><span className="account-stat-icon">★</span><div><strong>{ratingCount}</strong><span>{tx('ratings')}</span></div></article>
      </section>

      <div className="account-settings-grid">
        <section className="account-panel">
          <div className="account-panel-heading"><div><span className="eyebrow">{tx('accountSettings')}</span><h2>{tx('profileDetails')}</h2></div><span className="account-panel-mark">✦</span></div>
          <form className="account-profile-form" onSubmit={saveProfile}>
            <label>{tx('name')}<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength="2" maxLength="80" required autoComplete="name" /></label>
            <label>{tx('email')}<input value={user.email || ''} readOnly aria-readonly="true" /></label>
            <p className="account-photo-hint">{tx('photoHint')}</p>
            <div className="account-form-footer"><span>{tx('profileNameHint')}</span><button className="primary-button" type="submit" disabled={profileSaving || displayName.trim().length < 2}>{profileSaving ? tx('saving') : tx('saveProfile')}</button></div>
          </form>
        </section>

        <section className="account-panel account-preferences-panel" ref={settingsPanelRef}>
          <div className="account-panel-heading"><div><span className="eyebrow">{tx('preferences')}</span><h2>{tx('securityAndLanguage')}</h2></div><span className="account-panel-mark">⚙</span></div>
          {focusSettings && <label className="account-language-row"><span><strong>{tx('siteLanguage')}</strong><small>{tx('languageDescription')}</small></span><select value={lang} onChange={(event) => onLanguageChange(event.target.value)}><option value="ar">العربية</option><option value="en">English</option></select></label>}
          <div className="privacy-controls"><div className="privacy-heading"><strong>{tx('privacyTitle')}</strong><small>{tx('privacyDescription')}</small></div>
            <label className="privacy-toggle"><span><strong>{tx('publicProfileToggle')}</strong><small>{tx('publicProfileToggleHint')}</small></span><input type="checkbox" checked={profile?.is_profile_public ?? true} disabled={profileSaving} onChange={(event) => onSavePrivacy('is_profile_public', event.target.checked)} /></label>
            <label className="privacy-toggle"><span><strong>{tx('shareWatchlistToggle')}</strong><small>{tx('shareWatchlistHint')}</small></span><input type="checkbox" checked={Boolean(profile?.share_watchlist)} disabled={profileSaving} onChange={(event) => onSavePrivacy('share_watchlist', event.target.checked)} /></label>
            <label className="privacy-toggle"><span><strong>{tx('shareActivityToggle')}</strong><small>{tx('shareActivityHint')}</small></span><input type="checkbox" checked={Boolean(profile?.share_activity)} disabled={profileSaving} onChange={(event) => onSavePrivacy('share_activity', event.target.checked)} /></label>
            <label className="privacy-toggle"><span><strong>{tx('shareRatingsToggle')}</strong><small>{tx('shareRatingsHint')}</small></span><input type="checkbox" checked={Boolean(profile?.share_ratings)} disabled={profileSaving} onChange={(event) => onSavePrivacy('share_ratings', event.target.checked)} /></label>
          </div>
          <div className="blocked-users-section"><strong>{tx('blockedUsers')}</strong>{blockedProfiles.length ? blockedProfiles.map((blocked) => <div className="blocked-user-row" key={blocked.id}><span>{blocked.display_name || tx('memberRole')}</span><button type="button" className="text-button" onClick={() => onUnblock(blocked.id)}>{tx('unblock')}</button></div>) : <small>{tx('noBlockedUsers')}</small>}</div>
          <button className="account-action-row" onClick={onRequestPasswordReset}><span><strong>{tx('changePassword')}</strong><small>{tx('passwordResetHint')}</small></span><span className="account-action-arrow" aria-hidden="true">↗</span></button>
          <button className="account-action-row account-logout-row" onClick={onSignOut}><span><strong>{tx('signOut')}</strong><small>{tx('signOutHint')}</small></span><span className="account-action-arrow" aria-hidden="true">↗</span></button>
        </section>
      </div>

      <section className="account-content-panel">
        <div className="account-content-heading"><div><span className="eyebrow">{tx('savedForYou')}</span><h2>{tx('savedTitles')}</h2></div><button className="text-button" onClick={onShowWatchlist}>{tx('viewAll')}</button></div>
        {savedAnime.length ? <div className="account-title-list">{savedAnime.slice(0, 5).map((item) => <div className="account-title-row" key={item.id}><button className="account-title-open" onClick={() => onOpenAnime(item)}><span className="account-title-poster" style={{ backgroundImage: posterUrl(item.poster_path) ? `url("${posterUrl(item.poster_path)}")` : undefined }} aria-hidden="true" /><span className="account-title-copy"><strong>{animeTitle(item, lang)}</strong><small>{(item.genres || []).slice(0, 2).map((value) => genreLabel(value, lang)).join(' · ') || tx('animeLibrary')} · {item.year || '—'}</small></span><span className="account-action-arrow" aria-hidden="true">↗</span></button><select className="account-title-status" aria-label={`${tx('status')} ${animeTitle(item, lang)}`} value={watchlistStatuses[item.id] || 'planned'} onChange={(event) => onSetAnimeStatus(item, event.target.value)}><option value="planned">{tx('statusPlanned')}</option><option value="watching">{tx('statusWatching')}</option><option value="completed">{tx('statusCompleted')}</option><option value="on_hold">{tx('statusOnHold')}</option><option value="dropped">{tx('statusDropped')}</option></select></div>)}</div> : <div className="account-empty-state"><span className="account-empty-icon">♡</span><p>{tx('emptyList')}</p><button className="secondary-button" onClick={onShowWatchlist}>{tx('discover')}</button></div>}
      </section>

      {progressItems.length > 0 && <section className="account-content-panel">
        <div className="account-content-heading"><div><span className="eyebrow">{tx('savedForYou')}</span><h2>{tx('continueWatching')}</h2></div></div>
        <div className="account-title-list">{progressItems.slice(0, 5).map(({ entry, item }) => <button className="account-title-row" key={entry.anime_id} onClick={() => onOpenAnime(item)}><span className="account-title-poster" style={{ backgroundImage: posterUrl(item.poster_path) ? `url("${posterUrl(item.poster_path)}")` : undefined }} aria-hidden="true" /><span className="account-title-copy"><strong>{animeTitle(item, lang)}</strong><small>{tx('episode')} {entry.episode_number} · {Math.floor((entry.position_seconds || 0) / 60)} {tx('minute')}</small></span><span className="account-action-arrow" aria-hidden="true">↗</span></button>)}</div>
      </section>}

      {savedAnime.length > 0 && <section className="account-content-panel">
        <div className="account-content-heading"><div><span className="eyebrow">{tx('followingUpdates')}</span><h2>{tx('newEpisodes')}</h2></div><span className="account-update-count">{followUpdates.length}</span></div>
        {followUpdates.length ? <div className="account-title-list">{followUpdates.slice(0, 8).map((episode) => {
          const item = savedAnime.find((title) => title.id === episode.anime_id);
          if (!item) return null;
          const date = episode.air_date ? new Date(`${episode.air_date}T00:00:00Z`).toLocaleDateString(lang === 'ar' ? 'ar-IQ' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
          const title = lang === 'ar' ? episode.title_ar || episode.title_en : episode.title_en || episode.title_ar;
          return <button className="account-title-row" key={episode.id} onClick={() => onOpenAnime(item)}><span className="account-title-poster" style={{ backgroundImage: posterUrl(item.poster_path) ? `url("${posterUrl(item.poster_path)}")` : undefined }} aria-hidden="true" /><span className="account-title-copy"><strong>{animeTitle(item, lang)}</strong><small>{episode.season_number > 0 ? `${tx('season')} ${episode.season_number} · ` : ''}{tx('episode')} {episode.episode_number}{title ? ` · ${title}` : ''}{date ? ` · ${date}` : ''}</small></span><span className="account-new-badge">{tx('new')}</span></button>;
        })}</div> : <div className="account-empty-state"><span className="account-empty-icon" aria-hidden="true">◷</span><p>{tx('noNewEpisodes')}</p></div>}
      </section>}
    </div>
  );
}
