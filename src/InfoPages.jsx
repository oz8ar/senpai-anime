import React, { useState } from 'react';
import { t } from './i18n.js';

const COPY = {
  ar: {
    about: {
      eyebrow: 'عن سِنباي', title: 'مكانك لاكتشاف الأنمي', intro: 'سِنباي مكتبة مجتمعية لاكتشاف العناوين وتنظيم قائمة المشاهدة ومتابعة مواعيد الحلقات.',
      sections: [
        ['معلومات العناوين', 'تُستخدم TMDB لعرض البيانات الوصفية والصور ومواعيد الحلقات. TMDB لا يوفر روابط بث أو ملفات فيديو.'],
        ['المشاهدة', 'تُعرض الحلقات فقط عندما يضيف المدير مصدرًا يملك حق استخدامه. إذا لاحظت مشكلة، أرسل بلاغًا من صفحة التواصل.'],
        ['المجتمع', 'تقدر تتابع الأصدقاء وتشارك ملفك أو قائمتك ونشاطك حسب إعدادات الخصوصية في حسابك.'],
      ],
    },
    privacy: {
      eyebrow: 'الخصوصية', title: 'سياسة الخصوصية', intro: 'نستخدم بيانات الحساب لتشغيل ميزات الموقع وحفظ قائمتك وتقدم المشاهدة.',
      sections: [
        ['البيانات المحفوظة', 'يحفظ الموقع البريد الإلكتروني لدى خدمة تسجيل الدخول، واسم العرض والصورة وإعدادات الخصوصية وقائمة المشاهدة والتقييمات وتقدم المشاهدة في Supabase.'],
        ['ما يراه الآخرون', 'الملف العام والقائمة والنشاط وعدد التقييمات تبقى خاصة افتراضيًا. أنت تختار ما تشاركه من إعدادات الحساب.'],
        ['الاحتفاظ والحذف', 'تقدر إيقاف المشاركة من إعدادات الخصوصية. لطلب مساعدة بشأن بيانات الحساب، استخدم نموذج التواصل.'],
      ],
    },
    terms: {
      eyebrow: 'الشروط', title: 'شروط الاستخدام', intro: 'باستخدام الموقع، توافق على اتباع هذه القواعد البسيطة.',
      sections: [
        ['الحساب', 'حافظ على بيانات دخولك ولا تستخدم الموقع لانتحال شخصية أو مضايقة الآخرين.'],
        ['المحتوى والحقوق', 'لا ترفع أو تشارك أي فيديو أو صورة أو وصف ما لم يكن لديك حق استخدامها. يمكن إزالة المحتوى المخالف بعد مراجعته.'],
        ['المجتمع', 'استخدم المتابعة والتقييمات والتقارير باحترام. قد تُقيّد الحسابات التي تسيء استخدام الموقع أو أدواته.'],
      ],
    },
  },
  en: {
    about: {
      eyebrow: 'About Senpai', title: 'Your place to discover anime', intro: 'Senpai is a community library for discovering titles, organizing a watchlist, and following episode dates.',
      sections: [
        ['Title information', 'TMDB provides metadata, images, and episode dates. TMDB does not provide streams or video files.'],
        ['Watching', 'Episodes appear only when an administrator adds a source they have the right to use. Send a report from Contact if you notice a problem.'],
        ['Community', 'Follow friends and share your profile, list, or activity through your account privacy settings.'],
      ],
    },
    privacy: {
      eyebrow: 'Privacy', title: 'Privacy policy', intro: 'We use account data to run the site and save your list and watch progress.',
      sections: [
        ['Stored data', 'Sign-in email is handled by the authentication service. Display name, photo, privacy choices, watchlist, ratings, and watch progress are stored in Supabase.'],
        ['What others can see', 'Your public profile, list, activity, and rating count are private by default. You choose what to share in Account settings.'],
        ['Retention and requests', 'You can turn sharing off in Privacy settings. Use the Contact form to request help with account data.'],
      ],
    },
    terms: {
      eyebrow: 'Terms', title: 'Terms of use', intro: 'By using the site, you agree to follow these basic rules.',
      sections: [
        ['Accounts', 'Keep your sign-in details private and do not impersonate or harass other people.'],
        ['Content and rights', 'Do not upload or share video, images, or descriptions unless you have the right to use them. Reported material may be reviewed and removed.'],
        ['Community', 'Use follows, ratings, and reports respectfully. Accounts that misuse the site or its tools may be restricted.'],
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
