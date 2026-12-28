import React, { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase.js';
import { t } from './i18n.js';

function friendAvatar(friend) {
  const initial = String(friend?.display_name || '?').trim().slice(0, 1).toLocaleUpperCase();
  return <span className="message-avatar">{friend?.avatar_url ? <img src={friend.avatar_url} alt="" loading="lazy" /> : initial}</span>;
}

export default function MessagesPage({ user, lang, onSignIn, onOpenProfile }) {
  const tx = (key) => t(lang, key);
  const [friends, setFriends] = useState([]);
  const [selectedFriendId, setSelectedFriendId] = useState('');
  const [messages, setMessages] = useState([]);
  const [body, setBody] = useState('');
  const [friendsLoading, setFriendsLoading] = useState(true);
  const [threadLoading, setThreadLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);
  const selectedFriend = friends.find((friend) => friend.id === selectedFriendId);

  useEffect(() => {
    let active = true;
    if (!user) { setFriends([]); setFriendsLoading(false); return undefined; }
    setFriendsLoading(true);
    setError('');
    async function loadFriends() {
      const { data: relationships, error: relationshipError } = await supabase.from('user_follows')
        .select('follower_id,following_id').or(`follower_id.eq.${user.id},following_id.eq.${user.id}`);
      if (relationshipError) throw relationshipError;
      const outgoing = new Set((relationships || []).filter((row) => row.follower_id === user.id).map((row) => row.following_id));
      const incoming = new Set((relationships || []).filter((row) => row.following_id === user.id).map((row) => row.follower_id));
      const ids = [...outgoing].filter((id) => incoming.has(id));
      if (!ids.length) return [];
      const { data, error: profileError } = await supabase.from('public_profile_directory')
        .select('id,display_name,avatar_url').in('id', ids).order('display_name');
      if (profileError) throw profileError;
      return data || [];
    }
    loadFriends().then((data) => {
      if (!active) return;
      setFriends(data);
      setSelectedFriendId((current) => data.some((friend) => friend.id === current) ? current : data[0]?.id || '');
    }).catch((cause) => { if (active) setError(cause.message || tx('loadMessagesFailed')); })
      .finally(() => { if (active) setFriendsLoading(false); });
    return () => { active = false; };
  }, [user?.id, lang]);

  useEffect(() => {
    if (!user || !selectedFriendId) { setMessages([]); return undefined; }
    let active = true;
    setThreadLoading(true);
    setError('');
    async function loadThread() {
      const filter = `and(sender_id.eq.${user.id},recipient_id.eq.${selectedFriendId}),and(sender_id.eq.${selectedFriendId},recipient_id.eq.${user.id})`;
      const { data, error: threadError } = await supabase.from('direct_messages')
        .select('id,sender_id,recipient_id,body,created_at,read_at').or(filter)
        .order('created_at', { ascending: false }).limit(200);
      if (threadError) throw threadError;
      if (!active) return;
      const rows = [...(data || [])].reverse();
      setMessages(rows);
      const unreadIds = rows.filter((message) => message.recipient_id === user.id && !message.read_at).map((message) => message.id);
      if (unreadIds.length) {
        const readAt = new Date().toISOString();
        const { error: readError } = await supabase.from('direct_messages').update({ read_at: readAt }).in('id', unreadIds);
        if (!readError && active) setMessages((current) => current.map((message) => unreadIds.includes(message.id) ? { ...message, read_at: readAt } : message));
      }
    }
    loadThread().catch((cause) => { if (active) setError(cause.message || tx('loadMessagesFailed')); })
      .finally(() => { if (active) setThreadLoading(false); });
    const interval = window.setInterval(() => {
      loadThread().catch((cause) => { if (active) setError(cause.message || tx('loadMessagesFailed')); });
    }, 8000);
    return () => { active = false; window.clearInterval(interval); };
  }, [user?.id, selectedFriendId, lang]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages]);

  async function sendMessage(event) {
    event.preventDefault();
    const nextBody = body.trim();
    if (!user || !selectedFriend || !nextBody || busy) return;
    setBusy(true);
    setError('');
    const { error: sendError } = await supabase.from('direct_messages').insert({ sender_id: user.id, recipient_id: selectedFriend.id, body: nextBody });
    if (sendError) setError(sendError.message);
    else { setBody(''); const filter = `and(sender_id.eq.${user.id},recipient_id.eq.${selectedFriend.id}),and(sender_id.eq.${selectedFriend.id},recipient_id.eq.${user.id})`; const { data } = await supabase.from('direct_messages').select('id,sender_id,recipient_id,body,created_at,read_at').or(filter).order('created_at', { ascending: false }).limit(200); setMessages([...(data || [])].reverse()); }
    setBusy(false);
  }

  if (!user) return <section className="messages-page"><header className="social-page-heading"><div><span className="eyebrow">{tx('community')}</span><h1>{tx('messagesTitle')}</h1><p>{tx('messagesDescription')}</p></div></header><div className="empty-state"><p>{tx('messageSignIn')}</p><button className="primary-button" type="button" onClick={onSignIn}>{tx('signin')}</button></div></section>;

  return <section className="messages-page">
    <header className="social-page-heading"><div><span className="eyebrow">{tx('community')}</span><h1>{tx('messagesTitle')}</h1><p>{tx('messagesDescription')}</p></div></header>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="messages-layout">
      <aside className="message-friends" aria-label={tx('messageFriends')}><h2>{tx('messageFriends')}</h2>{friendsLoading ? <p className="message-empty">{tx('loadingMessages')}</p> : friends.length ? friends.map((friend) => <button key={friend.id} className={`message-friend ${selectedFriendId === friend.id ? 'active' : ''}`} type="button" onClick={() => setSelectedFriendId(friend.id)}>{friendAvatar(friend)}<span>{friend.display_name || tx('memberRole')}</span></button>) : <p className="message-empty">{tx('noFriendsToMessage')}</p>}</aside>
      <section className="message-thread" aria-label={selectedFriend ? `${tx('conversationWith')} ${selectedFriend.display_name}` : tx('messagesTitle')}>
        {selectedFriend ? <><header className="message-thread-heading"><button type="button" className="message-friend-profile" onClick={() => onOpenProfile(selectedFriend.id)}>{friendAvatar(selectedFriend)}<span><strong>{selectedFriend.display_name || tx('memberRole')}</strong><small>{tx('mutualFollowOnly')}</small></span></button></header>
          <div className="message-history" aria-live="polite">{threadLoading && !messages.length ? <p className="message-empty">{tx('loadingMessages')}</p> : messages.length ? messages.map((message) => <article key={message.id} className={`message-row ${message.sender_id === user.id ? 'own' : ''}`}><div className="message-bubble"><p>{message.body}</p><small>{new Date(message.created_at).toLocaleTimeString(lang === 'ar' ? 'ar-IQ' : 'en-US', { hour: 'numeric', minute: '2-digit' })}{message.sender_id === user.id && message.read_at ? ` · ${tx('messageSeen')}` : ''}</small></div></article>) : <p className="message-empty">{tx('noMessagesYet')}</p>}<div ref={bottomRef} /></div>
          <form className="message-compose" onSubmit={sendMessage}><label className="visually-hidden" htmlFor="direct-message-body">{tx('writeMessage')}</label><textarea id="direct-message-body" rows="2" maxLength="2000" value={body} onChange={(event) => setBody(event.target.value)} placeholder={tx('writeMessage')} /><button className="primary-button" type="submit" disabled={busy || !body.trim()}>{busy ? tx('sending') : tx('sendMessage')}</button></form>
        </> : <div className="message-thread-empty"><span aria-hidden="true">✉</span><strong>{friendsLoading ? tx('loadingMessages') : tx('chooseFriend')}</strong><p>{tx('mutualFollowOnly')}</p></div>}
      </section>
    </div>
  </section>;
}
