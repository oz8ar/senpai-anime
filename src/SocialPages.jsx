import React from 'react';
import { animeTitle, t } from './i18n.js';

function rankKey(profile) {
  const points = Number(profile?.followers_count || 0) + (Number(profile?.completed_count || 0) * 3) + (Number(profile?.ratings_count || 0) * 2);
  if (points >= 60) return 'rankLegend';
  if (points >= 25) return 'rankStar';
  if (points >= 10) return 'rankRegular';
  return 'rankNewcomer';
}

function statusKey(status) {
  return `status${status === 'on_hold' ? 'OnHold' : String(status || 'planned')[0].toUpperCase() + String(status || 'planned').slice(1)}`;
}

function Avatar({ profile, className = '' }) {
  const initial = String(profile?.display_name || '?').trim().slice(0, 1).toLocaleUpperCase();
  return <span className={`social-avatar ${className}`} aria-hidden="true">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" loading="lazy" /> : initial}</span>;
}

function SocialPersonCard({ profile, followed, busy, lang, onFollow, onReport, onBlock, onOpen }) {
  const tx = (key) => t(lang, key);
  return <article className="social-person-card">
    <button className="social-person-main" type="button" onClick={() => onOpen(profile.id)}>
      <Avatar profile={profile} />
      <span className="social-person-copy"><strong>{profile.display_name || tx('memberRole')}</strong><span className="social-rank">{tx(rankKey(profile))}</span><small>{Number(profile.followers_count || 0)} {tx('followers')}</small></span>
      <span className="social-open-mark" aria-hidden="true">↗</span>
    </button>
    <div className="social-person-actions"><button className={`social-follow-button ${followed ? 'is-following' : ''}`} type="button" disabled={busy} onClick={() => onFollow(profile)}>{busy ? '…' : followed ? tx('unfollowPerson') : tx('followPerson')}</button><button className="social-text-action" type="button" onClick={() => onReport(profile)}>{tx('reportUser')}</button><button className="social-text-action" type="button" onClick={() => onBlock(profile)}>{tx('blockUser')}</button></div>
  </article>;
}

function ActivityFeed({ activity, anime, lang, onOpenProfile, onOpenAnime }) {
  const tx = (key) => t(lang, key);
  if (!activity?.length) return <div className="social-empty-note">{tx('noCommunityActivity')}</div>;
  return <div className="social-activity-list">{activity.map((entry) => {
    const item = anime.find((title) => title.id === entry.anime_id);
    const title = lang === 'ar' ? entry.title_ar || entry.title : entry.title_en || entry.title;
    const when = new Date(entry.created_at).toLocaleDateString(lang === 'ar' ? 'ar-IQ' : 'en-US', { month: 'short', day: 'numeric' });
    const action = entry.activity_type === 'rated' ? `${tx('activityRated')} ★ ${entry.score}/5`
      : entry.activity_type === 'watch_status' ? `${tx('activityStatus')} · ${tx(statusKey(entry.status))}` : tx('activityAdded');
    return <article className="social-activity-row" key={entry.id}>
      <button className="social-activity-avatar" type="button" onClick={() => onOpenProfile?.(entry.user_id)}><Avatar profile={entry} /></button>
      <div className="social-activity-copy"><button type="button" className="social-activity-user" onClick={() => onOpenProfile?.(entry.user_id)}>{entry.display_name}</button><span>{action} {item ? <button type="button" className="social-activity-title" onClick={() => onOpenAnime(item)}>{title}</button> : <strong>{title}</strong>}</span><small>{when}</small></div>
    </article>;
  })}</div>;
}

export function CommunityPage({ profiles, followingIds, activity, anime, busyId, loading, query, lang, user, onQueryChange, onFollow, onReport, onBlock, onOpenProfile, onOpenAnime, onSignIn }) {
  const tx = (key) => t(lang, key);
  const [showFollowing, setShowFollowing] = React.useState(false);
  const visibleProfiles = showFollowing ? profiles.filter((profile) => followingIds.includes(profile.id)) : profiles;
  const visibleActivity = user ? activity.filter((entry) => followingIds.includes(entry.user_id)) : activity;
  return <section className="social-page">
    <header className="social-page-heading"><div><span className="eyebrow">{tx('communityEyebrow')}</span><h1>{tx('communityTitle')}</h1><p>{tx('communityDescription')}</p></div>{!user && <button type="button" className="secondary-button" onClick={onSignIn}>{tx('signin')}</button>}</header>
    <label className="people-search"><span aria-hidden="true">⌕</span><input type="search" value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder={tx('searchPeople')} aria-label={tx('searchPeople')} /></label>
    <section className="social-content-section"><div className="social-section-heading"><h2>{tx('friendsActivity')}</h2><span className="eyebrow">{tx('community')}</span></div><ActivityFeed activity={visibleActivity} anime={anime} lang={lang} onOpenProfile={onOpenProfile} onOpenAnime={onOpenAnime} /></section>
    <div className="social-tabs"><button type="button" className={!showFollowing ? 'active' : ''} onClick={() => setShowFollowing(false)}>{tx('allPeople')}</button><button type="button" className={showFollowing ? 'active' : ''} disabled={!user} onClick={() => setShowFollowing(true)}>{tx('followingPeople')}</button></div>
    {loading ? <div className="empty-state">{tx('loadingPeople')}</div> : visibleProfiles.length ? <div className="social-people-grid">{visibleProfiles.map((person) => <SocialPersonCard key={person.id} profile={person} followed={followingIds.includes(person.id)} busy={busyId === person.id} lang={lang} onFollow={onFollow} onReport={onReport} onBlock={onBlock} onOpen={onOpenProfile} />)}</div> : <div className="empty-state">{showFollowing ? tx('noFollowingPeople') : query ? tx('noPeopleMatch') : tx('noPeople')}</div>}
  </section>;
}

export function PublicProfilePage({ profile, sharedWatchlist, activity, anime, ownProfileId, followed, busy, loading, lang, onFollow, onReport, onBlock, onOpenProfile, onOpenAnime, onBack }) {
  const tx = (key) => t(lang, key);
  if (loading) return <section className="social-page"><div className="empty-state">{tx('loadingProfile')}</div></section>;
  if (!profile) return <section className="social-page"><div className="empty-state">{tx('profileNotFound')}<button className="text-button social-back-link" type="button" onClick={onBack}>{tx('backToCommunity')}</button></div></section>;
  const isOwnProfile = profile.id === ownProfileId;
  return <section className="social-page">
    <header className="social-page-heading"><div><span className="eyebrow">{tx('publicProfile')}</span><h1>{profile.display_name || tx('memberRole')}</h1><p>{tx('publicProfileDescription')}</p></div><button className="quiet-button" type="button" onClick={onBack}>{tx('backToCommunity')}</button></header>
    <article className="public-profile-card">
      <div className="public-profile-identity"><Avatar profile={profile} className="public-profile-avatar" /><div><h2>{profile.display_name || tx('memberRole')}</h2><span className="social-rank public-rank">{tx(rankKey(profile))}</span></div></div>
      {!isOwnProfile && <div className="public-profile-actions"><button className={`social-follow-button public-follow-button ${followed ? 'is-following' : ''}`} type="button" disabled={busy} onClick={() => onFollow(profile)}>{busy ? '…' : followed ? tx('unfollowPerson') : tx('followPerson')}</button><button className="social-text-action" type="button" onClick={() => onReport(profile)}>{tx('reportUser')}</button><button className="social-text-action" type="button" onClick={() => onBlock(profile)}>{tx('blockUser')}</button></div>}
      <div className="public-profile-stats"><div><strong>{Number(profile.followers_count || 0)}</strong><span>{tx('followers')}</span></div><div><strong>{Number(profile.following_count || 0)}</strong><span>{tx('followingPeople')}</span></div>{profile.share_watchlist && <div><strong>{Number(profile.completed_count || 0)}</strong><span>{tx('statusCompleted')}</span></div>}{profile.share_ratings && <div><strong>{Number(profile.ratings_count || 0)}</strong><span>{tx('ratings')}</span></div>}</div>
      <p className="public-profile-note">{tx('publicProfilePrivacy')}</p>
    </article>
    {profile.share_watchlist && <section className="social-content-section"><div className="social-section-heading"><h2>{tx('sharedWatchlist')}</h2></div>{sharedWatchlist?.length ? <div className="shared-watchlist-grid">{sharedWatchlist.map((entry) => { const title = lang === 'ar' ? entry.title_ar || entry.title : entry.title_en || entry.title; const item = anime.find((row) => row.id === entry.anime_id); return <button className="shared-watchlist-item" key={entry.anime_id} type="button" disabled={!item} onClick={() => item && onOpenAnime(item)}><strong>{title}</strong><small>{tx(statusKey(entry.status))}</small></button>; })}</div> : <div className="social-empty-note">{tx('emptyList')}</div>}</section>}
    {profile.share_activity && <section className="social-content-section"><div className="social-section-heading"><h2>{tx('friendsActivity')}</h2></div><ActivityFeed activity={activity} anime={anime} lang={lang} onOpenProfile={onOpenProfile} onOpenAnime={onOpenAnime} /></section>}
  </section>;
}

export function NotificationsPanel({ updates, anime, lang, onOpenAnime, onClose }) {
  const tx = (key) => t(lang, key);
  return <section className="notifications-panel" aria-label={tx('notifications')}>
    <header><div><span className="eyebrow">{tx('notifications')}</span><h2>{tx('newEpisodes')}</h2></div><button type="button" className="quiet-button" onClick={onClose}>{tx('close')}</button></header>
    {updates.length ? <div className="notification-list">{updates.map((episode) => { const item = anime.find((title) => title.id === episode.anime_id); if (!item) return null; return <button type="button" className="notification-row" key={episode.id} onClick={() => { onOpenAnime(item); onClose(); }}><span><strong>{animeTitle(item, lang)}</strong><small>{tx('episodeWord')} {episode.episode_number}{episode.air_date ? ` · ${episode.air_date}` : ''}</small></span><span className="account-new-badge">{tx('new')}</span></button>; })}</div> : <div className="social-empty-note">{tx('noNewEpisodes')}</div>}
  </section>;
}

export { rankKey as communityRankKey };
