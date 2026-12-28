import React from 'react';
import { t } from './i18n.js';

function rankKey(profile) {
  const followers = Number(profile?.followers_count || 0);
  if (followers >= 100) return 'rankLegend';
  if (followers >= 25) return 'rankStar';
  if (followers >= 5) return 'rankRegular';
  return 'rankNewcomer';
}

function avatarInitial(profile) {
  return String(profile?.display_name || '?').trim().slice(0, 1).toLocaleUpperCase();
}

function Avatar({ profile, className = '' }) {
  return <span className={`social-avatar ${className}`} aria-hidden="true">
    {profile?.avatar_url ? <img src={profile.avatar_url} alt="" loading="lazy" /> : avatarInitial(profile)}
  </span>;
}

function SocialPersonCard({ profile, followed, busy, lang, onFollow, onOpen }) {
  const tx = (key) => t(lang, key);
  return <article className="social-person-card">
    <button className="social-person-main" type="button" onClick={() => onOpen(profile.id)}>
      <Avatar profile={profile} />
      <span className="social-person-copy">
        <strong>{profile.display_name || tx('memberRole')}</strong>
        <span className="social-rank">{tx(rankKey(profile))}</span>
        <small>{Number(profile.followers_count || 0)} {tx('followers')}</small>
      </span>
      <span className="social-open-mark" aria-hidden="true">↗</span>
    </button>
    <button className={`social-follow-button ${followed ? 'is-following' : ''}`} type="button" disabled={busy} onClick={() => onFollow(profile)}>
      {busy ? '…' : followed ? tx('unfollowPerson') : tx('followPerson')}
    </button>
  </article>;
}

export function CommunityPage({ profiles, followingIds, busyId, loading, query, lang, user, onQueryChange, onFollow, onOpenProfile, onSignIn }) {
  const tx = (key) => t(lang, key);
  const [showFollowing, setShowFollowing] = React.useState(false);
  const visibleProfiles = showFollowing ? profiles.filter((profile) => followingIds.includes(profile.id)) : profiles;
  return <section className="social-page">
    <header className="social-page-heading">
      <div><span className="eyebrow">{tx('communityEyebrow')}</span><h1>{tx('communityTitle')}</h1><p>{tx('communityDescription')}</p></div>
      {!user && <button type="button" className="secondary-button" onClick={onSignIn}>{tx('signin')}</button>}
    </header>
    <label className="people-search"><span aria-hidden="true">⌕</span><input type="search" value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder={tx('searchPeople')} aria-label={tx('searchPeople')} /></label>
    <div className="social-tabs"><button type="button" className={!showFollowing ? 'active' : ''} onClick={() => setShowFollowing(false)}>{tx('allPeople')}</button><button type="button" className={showFollowing ? 'active' : ''} disabled={!user} onClick={() => setShowFollowing(true)}>{tx('followingPeople')}</button></div>
    {loading ? <div className="empty-state">{tx('loadingPeople')}</div> : visibleProfiles.length ? <div className="social-people-grid">{visibleProfiles.map((person) => <SocialPersonCard key={person.id} profile={person} followed={followingIds.includes(person.id)} busy={busyId === person.id} lang={lang} onFollow={onFollow} onOpen={onOpenProfile} />)}</div> : <div className="empty-state">{showFollowing ? tx('noFollowingPeople') : query ? tx('noPeopleMatch') : tx('noPeople')}</div>}
  </section>;
}

export function PublicProfilePage({ profile, ownProfileId, followed, busy, loading, lang, onFollow, onBack }) {
  const tx = (key) => t(lang, key);
  if (loading) return <section className="social-page"><div className="empty-state">{tx('loadingProfile')}</div></section>;
  if (!profile) return <section className="social-page"><div className="empty-state">{tx('profileNotFound')}<button className="text-button social-back-link" type="button" onClick={onBack}>{tx('backToCommunity')}</button></div></section>;
  const isOwnProfile = profile.id === ownProfileId;
  return <section className="social-page">
    <header className="social-page-heading"><div><span className="eyebrow">{tx('publicProfile')}</span><h1>{profile.display_name || tx('memberRole')}</h1><p>{tx('publicProfileDescription')}</p></div><button className="quiet-button" type="button" onClick={onBack}>{tx('backToCommunity')}</button></header>
    <article className="public-profile-card">
      <div className="public-profile-identity"><Avatar profile={profile} className="public-profile-avatar" /><div><h2>{profile.display_name || tx('memberRole')}</h2><span className="social-rank public-rank">{tx(rankKey(profile))}</span></div></div>
      {!isOwnProfile && <button className={`social-follow-button public-follow-button ${followed ? 'is-following' : ''}`} type="button" disabled={busy} onClick={() => onFollow(profile)}>{busy ? '…' : followed ? tx('unfollowPerson') : tx('followPerson')}</button>}
      <div className="public-profile-stats"><div><strong>{Number(profile.followers_count || 0)}</strong><span>{tx('followers')}</span></div><div><strong>{Number(profile.following_count || 0)}</strong><span>{tx('followingPeople')}</span></div></div>
      <p className="public-profile-note">{tx('publicProfilePrivacy')}</p>
    </article>
  </section>;
}

export { rankKey as communityRankKey };
