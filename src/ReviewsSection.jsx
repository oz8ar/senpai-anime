import React, { useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import { t } from './i18n.js';

export default function ReviewsSection({ anime, user, lang, onSignIn }) {
  const tx = (key) => t(lang, key);
  const [reviews, setReviews] = useState([]);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [reload, setReload] = useState(0);
  const ownReview = reviews.find((review) => review.user_id === user?.id);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    supabase.from('anime_review_feed').select('id,anime_id,user_id,display_name,avatar_url,body,created_at,updated_at')
      .eq('anime_id', anime.id).order('created_at', { ascending: false }).limit(100)
      .then(({ data, error: reviewError }) => {
        if (!active) return;
        if (reviewError) setError(reviewError.message);
        else {
          const rows = data || [];
          setReviews(rows);
          setBody(rows.find((review) => review.user_id === user?.id)?.body || '');
        }
        setLoading(false);
      }).catch((cause) => {
        if (active) { setError(cause.message || tx('loadReviewsFailed')); setLoading(false); }
      });
    return () => { active = false; };
  }, [anime.id, user?.id, reload]);

  async function saveReview(event) {
    event.preventDefault();
    if (!user) { onSignIn(); return; }
    const nextBody = body.trim();
    if (nextBody.length < 3) return;
    setBusy(true);
    setError('');
    setSaved(false);
    const { error: saveError } = await supabase.from('anime_reviews').upsert({
      anime_id: anime.id,
      user_id: user.id,
      body: nextBody,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'anime_id,user_id' });
    if (saveError) setError(saveError.message);
    else { setSaved(true); setReload((value) => value + 1); }
    setBusy(false);
  }

  async function deleteReview() {
    if (!ownReview || !user) return;
    setBusy(true);
    setError('');
    const { error: deleteError } = await supabase.from('anime_reviews').delete().eq('anime_id', anime.id).eq('user_id', user.id);
    if (deleteError) setError(deleteError.message);
    else { setBody(''); setReload((value) => value + 1); }
    setBusy(false);
  }

  return <section className="review-section" aria-labelledby="reviews-heading">
    <header className="review-section-heading"><div><span className="eyebrow">{tx('community')}</span><h3 id="reviews-heading">{tx('reviewsTitle')}</h3></div><span className="review-count">{reviews.length}</span></header>
    <form className="review-form" onSubmit={saveReview}>
      {user ? <label className="visually-hidden" htmlFor="anime-review-body">{tx('reviewPlaceholder')}</label> : <p className="review-signin-copy">{tx('reviewSignIn')}</p>}
      <textarea id="anime-review-body" value={body} onChange={(event) => { setBody(event.target.value); setSaved(false); }} minLength="3" maxLength="2000" rows="3" placeholder={tx('reviewPlaceholder')} disabled={!user || busy} />
      <div className="review-form-actions">{ownReview && <button className="text-button" type="button" disabled={busy} onClick={deleteReview}>{tx('deleteReview')}</button>}<button className="primary-button" type="submit" disabled={busy || (user && body.trim().length < 3)}>{busy ? tx('saving') : ownReview ? tx('updateReview') : tx('postReview')}</button>{!user && <button className="secondary-button" type="button" onClick={onSignIn}>{tx('signin')}</button>}</div>
    </form>
    {saved && <p className="contact-success" role="status">{tx('reviewSaved')}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading ? <p className="review-empty">{tx('loadingReviews')}</p> : reviews.length ? <div className="review-list">{reviews.map((review) => <article className="review-card" key={review.id}>
      <header><span className="review-avatar">{review.avatar_url ? <img src={review.avatar_url} alt="" loading="lazy" /> : (review.display_name || tx('memberRole')).slice(0, 1)}</span><div><strong>{review.display_name || tx('memberRole')}</strong><small>{new Date(review.updated_at || review.created_at).toLocaleDateString(lang === 'ar' ? 'ar-IQ' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' })}{review.updated_at && review.created_at && Math.abs(new Date(review.updated_at) - new Date(review.created_at)) > 60_000 ? ` · ${tx('edited')}` : ''}</small></div>{review.user_id === user?.id && <span className="review-own-badge">{tx('yourReview')}</span>}</header>
      <p>{review.body}</p>
    </article>)}</div> : <p className="review-empty">{tx('noReviews')}</p>}
  </section>;
}
