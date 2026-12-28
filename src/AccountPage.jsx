import React, { useEffect, useState } from 'react';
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
  savedAnime,
  progressItems,
  ratingCount,
  lang,
  onLanguageChange,
  onSaveProfile,
  onOpenAnime,
  onShowWatchlist,
  onRequestPasswordReset,
  onSignIn,
  onSignOut,
  profileSaving,
}) {
  const tx = (key) => t(lang, key);
  const [displayName, setDisplayName] = useState(profile?.display_name || '');

  useEffect(() => {
    setDisplayName(profile?.display_name || '');
  }, [profile?.display_name]);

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
          <div className="account-avatar-large" aria-hidden="true">{initial}</div>
          <div className="account-profile-copy">
            <div className="account-name-line">
              <h2>{display}</h2>
              <span className="account-role">{profile?.role === 'admin' ? tx('adminRole') : tx('memberRole')}</span>
            </div>
            <p>{user.email}</p>
          </div>
        </div>
        <div className="account-banner-actions">
          <button className="secondary-button" onClick={onShowWatchlist}>{tx('watchlist')}</button>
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
            <div className="account-form-footer"><span>{tx('profileNameHint')}</span><button className="primary-button" type="submit" disabled={profileSaving || displayName.trim().length < 2}>{profileSaving ? tx('saving') : tx('saveProfile')}</button></div>
          </form>
        </section>

        <section className="account-panel account-preferences-panel">
          <div className="account-panel-heading"><div><span className="eyebrow">{tx('preferences')}</span><h2>{tx('securityAndLanguage')}</h2></div><span className="account-panel-mark">⚙</span></div>
          <label className="account-language-row"><span><strong>{tx('siteLanguage')}</strong><small>{tx('languageDescription')}</small></span><select value={lang} onChange={(event) => onLanguageChange(event.target.value)}><option value="ar">العربية</option><option value="en">English</option></select></label>
          <button className="account-action-row" onClick={onRequestPasswordReset}><span><strong>{tx('changePassword')}</strong><small>{tx('passwordResetHint')}</small></span><span className="account-action-arrow" aria-hidden="true">↗</span></button>
          <button className="account-action-row account-logout-row" onClick={onSignOut}><span><strong>{tx('signOut')}</strong><small>{tx('signOutHint')}</small></span><span className="account-action-arrow" aria-hidden="true">↗</span></button>
        </section>
      </div>

      <section className="account-content-panel">
        <div className="account-content-heading"><div><span className="eyebrow">{tx('savedForYou')}</span><h2>{tx('savedTitles')}</h2></div><button className="text-button" onClick={onShowWatchlist}>{tx('viewAll')}</button></div>
        {savedAnime.length ? <div className="account-title-list">{savedAnime.slice(0, 5).map((item) => <button className="account-title-row" key={item.id} onClick={() => onOpenAnime(item)}><span className="account-title-poster" style={{ backgroundImage: posterUrl(item.poster_path) ? `url("${posterUrl(item.poster_path)}")` : undefined }} aria-hidden="true" /><span className="account-title-copy"><strong>{animeTitle(item, lang)}</strong><small>{(item.genres || []).slice(0, 2).map((value) => genreLabel(value, lang)).join(' · ') || tx('animeLibrary')} · {item.year || '—'}</small></span><span className="account-action-arrow" aria-hidden="true">↗</span></button>)}</div> : <div className="account-empty-state"><span className="account-empty-icon" aria-hidden="true">♡</span><p>{tx('emptyList')}</p><button className="secondary-button" onClick={onShowWatchlist}>{tx('discover')}</button></div>}
      </section>

      {progressItems.length > 0 && <section className="account-content-panel">
        <div className="account-content-heading"><div><span className="eyebrow">{tx('savedForYou')}</span><h2>{tx('continueWatching')}</h2></div></div>
        <div className="account-title-list">{progressItems.slice(0, 5).map(({ entry, item }) => <button className="account-title-row" key={entry.anime_id} onClick={() => onOpenAnime(item)}><span className="account-title-poster" style={{ backgroundImage: posterUrl(item.poster_path) ? `url("${posterUrl(item.poster_path)}")` : undefined }} aria-hidden="true" /><span className="account-title-copy"><strong>{animeTitle(item, lang)}</strong><small>{tx('episode')} {entry.episode_number} · {Math.floor((entry.position_seconds || 0) / 60)} {tx('minute')}</small></span><span className="account-action-arrow" aria-hidden="true">↗</span></button>)}</div>
      </section>}
    </div>
  );
}
