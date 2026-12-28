import React, { useState } from 'react';
import { t } from './i18n.js';

const COPY = {
  ar: {
    about: {
      eyebrow: 'عن سِنباي', title: 'مكانك لاكتشاف الأنمي', intro: 'سِنباي دليل مجتمعي لاكتشاف الأنمي وقراءة تقييمات ومراجعات الأعضاء.',
      sections: [
        ['معلومات العناوين', 'تُستخدم TMDB لعرض البيانات الوصفية والصور ومواعيد الحلقات. TMDB لا يوفر روابط بث أو ملفات فيديو.'],
        ['الفيديوهات', 'الموقع يعرض معلومات عن الأنمي فقط، ولا يستضيف أو يشغّل حلقات أو فيديوهات.'],
        ['المجتمع', 'تقدر تتابع الأصدقاء، تكتب مراجعة، وتتراسل مع الحسابات التي تتابعك وتتابعها.'],
      ],
    },
    privacy: {
      eyebrow: 'الخصوصية', title: 'سياسة الخصوصية', intro: 'نستخدم بيانات الحساب لتشغيل الموقع وحفظ قائمتك ومراجعاتك ورسائلك.',
      sections: [
        ['البيانات المحفوظة', 'يحفظ الموقع بريد تسجيل الدخول واسم العرض والصورة وإعدادات الخصوصية وقائمة الأنمي والتقييمات والمراجعات والرسائل في Supabase.'],
        ['ما يراه الآخرون', 'الملف العام والقائمة والنشاط لها إعدادات مشاركة. المراجعات عامة لكن اسم وصورة الحساب الخاص ما تظهران معها. الرسائل الخاصة تظهر لطرفي المحادثة ما دام كل منهما يتابع الآخر ولم يحظر أحدهما الآخر.'],
        ['الاحتفاظ والحذف', 'تقدر إيقاف المشاركة من إعدادات الخصوصية. لطلب مساعدة بشأن بيانات الحساب، استخدم نموذج التواصل.'],
      ],
    },
    terms: {
      eyebrow: 'الشروط', title: 'شروط الاستخدام', intro: 'باستخدام الموقع، توافق على اتباع هذه القواعد البسيطة.',
      sections: [
        ['الحساب', 'حافظ على بيانات دخولك ولا تستخدم الموقع لانتحال شخصية أو مضايقة الآخرين.'],
        ['المحتوى والحقوق', 'الموقع دليل معلومات ولا يوفّر حلقات أو فيديوهات. لا تنشر مراجعات أو صورًا أو نصوصًا تنتهك حقوق الآخرين.'],
        ['المجتمع', 'استخدم المراجعات والرسائل والمتابعة باحترام. قد تُقيّد الحسابات التي تسيء استخدام الموقع أو تضايق الآخرين.'],
      ],
    },
  },
  en: {
    about: {
      eyebrow: 'About Senpai', title: 'Your place to discover anime', intro: 'Senpai is a community anime guide for discovering titles, ratings, and member reviews.',
      sections: [
        ['Title information', 'TMDB provides metadata, images, and episode dates. TMDB does not provide streams or video files.'],
        ['Video', 'The site provides anime information only. It does not host or play episodes or videos.'],
        ['Community', 'Follow friends, write a review, and message accounts that follow you back.'],
      ],
    },
    privacy: {
      eyebrow: 'Privacy', title: 'Privacy policy', intro: 'We use account data to run the site and save your list, reviews, and messages.',
      sections: [
        ['Stored data', 'Sign-in email is handled by the authentication service. Display name, photo, privacy choices, anime list, ratings, reviews, and messages are stored in Supabase.'],
        ['What others can see', 'Your profile, list, and activity have sharing settings. Anime reviews are public, but a private profile’s name and photo are hidden next to them. Private messages are visible only to both conversation members while they follow each other and neither has blocked the other.'],
        ['Retention and requests', 'You can turn sharing off in Privacy settings. Use the Contact form to request help with account data.'],
      ],
    },
    terms: {
      eyebrow: 'Terms', title: 'Terms of use', intro: 'By using the site, you agree to follow these basic rules.',
      sections: [
        ['Accounts', 'Keep your sign-in details private and do not impersonate or harass other people.'],
        ['Content and rights', 'This is an information guide and does not provide episodes or videos. Do not post reviews, images, or text that violate someone else’s rights.'],
        ['Community', 'Use reviews, messages, and follows respectfully. Accounts that misuse the site or harass others may be restricted.'],
      ],
    },
  },
};

export function InfoPage({ page, lang, user, reportTarget, onSignIn, onSubmitReport, onOpenContact }) {
  const tx = (key) => t(lang, key);
  const copy = COPY[lang]?.[page];
  if (!copy) return <ContactPage lang={lang} user={user} reportTarget={reportTarget} onSignIn={onSignIn} onSubmitReport={onSubmitReport} />;
  return <main className="info-page">
    <header className="info-page-heading"><span className="eyebrow">{copy.eyebrow}</span><h1>{copy.title}</h1><p>{copy.intro}</p></header>
    <div className="info-section-list">{copy.sections.map(([title, body]) => <section className="info-card" key={title}><h2>{title}</h2><p>{body}</p></section>)}</div>
    <button className="text-button info-contact-link" type="button" onClick={onOpenContact}>{tx('contact')}</button>
  </main>;
}

function ContactPage({ lang, user, reportTarget, onSignIn, onSubmitReport }) {
  const tx = (key) => t(lang, key);
  const isArabic = lang === 'ar';
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const targetName = reportTarget?.targetName || '';

  async function submit(event) {
    event.preventDefault();
    if (!user) return;
    setPending(true); setError('');
    try {
      await onSubmitReport({
        category: reportTarget?.category || 'site_feedback',
        target_user_id: reportTarget?.targetUserId || null,
        anime_id: reportTarget?.animeId || null,
        message: message.trim(),
      });
      setMessage(''); setSent(true);
    } catch (cause) { setError(cause.message || tx('reportFailed')); }
    finally { setPending(false); }
  }

  return <main className="info-page">
    <header className="info-page-heading"><span className="eyebrow">{tx('contact')}</span><h1>{reportTarget ? tx('reportTitle') : tx('contactTitle')}</h1><p>{reportTarget ? `${tx('reportDescription')}${targetName ? ` ${targetName}` : ''}` : tx('contactDescription')}</p></header>
    {!user ? <section className="info-card info-signin-card"><p>{tx('contactSignIn')}</p><button className="primary-button" type="button" onClick={onSignIn}>{tx('signin')}</button></section> : <form className="contact-form info-card" onSubmit={submit}>
      <label>{tx('message')}<textarea value={message} onChange={(event) => { setMessage(event.target.value); setSent(false); }} minLength="8" maxLength="1500" rows="7" required placeholder={tx('contactPlaceholder')} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {sent && <p className="contact-success" role="status">{tx('reportSent')}</p>}
      <button className="primary-button" type="submit" disabled={pending || message.trim().length < 8}>{pending ? tx('sending') : tx('sendMessage')}</button>
    </form>}
    <small className="info-footnote">{isArabic ? 'لا تضع كلمة مرورك أو معلومات دفع في الرسالة.' : 'Do not include your password or payment details in the message.'}</small>
  </main>;
}

export function CalendarPage({ episodes, anime, loading, lang, onOpenAnime }) {
  const tx = (key) => t(lang, key);
  const groups = episodes.reduce((all, episode) => {
    const list = all.get(episode.air_date) || [];
    list.push(episode); all.set(episode.air_date, list); return all;
  }, new Map());
  const dates = [...groups.keys()].sort();
  return <main className="info-page calendar-page">
    <header className="info-page-heading"><span className="eyebrow">{tx('calendar')}</span><h1>{tx('upcomingCalendar')}</h1><p>{tx('calendarDescription')}</p></header>
    {loading ? <div className="empty-state">{tx('loadingLibrary')}</div> : dates.length ? <div className="calendar-list">{dates.map((date) => <section className="calendar-day" key={date}><h2>{new Date(`${date}T00:00:00Z`).toLocaleDateString(lang === 'ar' ? 'ar-IQ' : 'en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}</h2><div>{groups.get(date).map((episode) => {
      const item = anime.find((title) => title.id === episode.anime_id);
      if (!item) return null;
      return <button className="calendar-episode" key={episode.id} type="button" onClick={() => onOpenAnime(item)}><span className="calendar-time">{episode.season_number > 0 ? `${tx('season')} ${episode.season_number} · ` : ''}{tx('episodeWord')} {episode.episode_number}</span><strong>{lang === 'ar' ? item.title_ar || item.title : item.title_en || item.title}</strong>{episode.title && <small>{lang === 'ar' ? episode.title_ar || episode.title : episode.title_en || episode.title}</small>}</button>;
    })}</div></section>)}</div> : <div className="empty-state">{tx('noUpcomingEpisodes')}</div>}
  </main>;
}
