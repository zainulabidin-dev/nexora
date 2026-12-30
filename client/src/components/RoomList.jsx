import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Hash, LockKeyhole, MessageCircle, Plus, Search, UserPlus, Users } from 'lucide-react';
import { formatTime, initials } from '../lib/format.js';

export default function RoomList({ conversations, activeId, loading, onCreateRoom, onJoinRoom }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('recent');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', topic: '', visibility: 'public' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    let list = conversations.filter((conversation) => {
      if (filter === 'rooms' && conversation.type !== 'room') return false;
      if (filter === 'dms' && conversation.type !== 'dm') return false;
      if (
        filter === 'discover' &&
        (conversation.type !== 'room' || conversation.joined || conversation.visibility !== 'public')
      )
        return false;
      if (filter === 'joined' && !conversation.joined) return false;
      if (!needle) return true;
      return [conversation.name, conversation.topic, conversation.otherUser?.username || '']
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
    if (sort === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'members') list = [...list].sort((a, b) => b.memberCount - a.memberCount);
    return list;
  }, [conversations, filter, query, sort]);

  async function handleCreate(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const room = await onCreateRoom(form);
      setForm({ name: '', topic: '', visibility: 'public' });
      setShowForm(false);
      window.location.assign(`/app/rooms/${room.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="conversation-list" aria-labelledby="conversations-heading">
      <div className="section-head">
        <h2 id="conversations-heading">Conversations</h2>
        <button
          type="button"
          className="icon-button"
          onClick={() => setShowForm((value) => !value)}
          aria-expanded={showForm}
          aria-label="Create room"
        >
          <Plus size={19} />
        </button>
      </div>

      <label className="search-field">
        <Search size={17} aria-hidden="true" />
        <span className="sr-only">Filter conversations</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter rooms and people" />
      </label>

      <div className="filter-row">
        <label>
          <span className="sr-only">Conversation filter</span>
          <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Conversation filter">
            <option value="all">All</option>
            <option value="joined">Joined</option>
            <option value="rooms">Rooms</option>
            <option value="dms">Direct messages</option>
            <option value="discover">Discover</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Conversation sort</span>
          <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Conversation sort">
            <option value="recent">Recent</option>
            <option value="name">Name</option>
            <option value="members">Members</option>
          </select>
        </label>
      </div>

      {showForm && (
        <form className="mini-form" onSubmit={handleCreate}>
          <label htmlFor="new-room-name">Room name</label>
          <input
            id="new-room-name"
            required
            minLength={2}
            maxLength={64}
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            placeholder="Design critique"
          />
          <label htmlFor="new-room-topic">Topic</label>
          <input
            id="new-room-topic"
            maxLength={180}
            value={form.topic}
            onChange={(event) => setForm({ ...form, topic: event.target.value })}
            placeholder="What belongs here?"
          />
          <label htmlFor="new-room-visibility">Visibility</label>
          <select
            id="new-room-visibility"
            value={form.visibility}
            onChange={(event) => setForm({ ...form, visibility: event.target.value })}
          >
            <option value="public">Public</option>
            <option value="private">Private</option>
          </select>
          {error && (
            <p className="notice notice--error" role="alert">
              {error}
            </p>
          )}
          <button className="button button--primary" type="submit" disabled={busy}>
            {busy ? 'Creating…' : 'Create room'}
          </button>
        </form>
      )}

      {loading ? (
        <div className="skeleton-list" aria-label="Loading conversations">
          {[1, 2, 3, 4].map((item) => (
            <span key={item} className="skeleton skeleton--row" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="empty-note">
          <MessageCircle size={22} aria-hidden="true" />
          <p>No conversations match this view.</p>
        </div>
      ) : (
        <ul className="room-list">
          {visible.map((conversation) => {
            const href = conversation.type === 'dm' ? `/app/dm/${conversation.id}` : `/app/rooms/${conversation.id}`;
            const content = (
              <>
                <span
                  className={`conversation-icon ${conversation.type === 'dm' ? 'conversation-icon--person' : ''}`}
                  aria-hidden="true"
                >
                  {conversation.type === 'dm' ? (
                    initials(conversation.name)
                  ) : conversation.visibility === 'private' ? (
                    <LockKeyhole size={16} />
                  ) : (
                    <Hash size={17} />
                  )}
                </span>
                <span className="conversation-copy">
                  <span className="conversation-title">
                    <strong>{conversation.name}</strong>
                    {conversation.lastMessageAt && (
                      <time dateTime={conversation.lastMessageAt}>{formatTime(conversation.lastMessageAt)}</time>
                    )}
                  </span>
                  <span className="conversation-preview">
                    {conversation.lastMessagePreview ||
                      conversation.topic ||
                      (conversation.type === 'dm' ? 'Start the conversation' : 'No messages yet')}
                  </span>
                  <span className="conversation-meta">
                    <Users size={13} aria-hidden="true" /> {conversation.memberCount}
                    <span aria-hidden="true">·</span> {conversation.onlineCount} online
                    {!conversation.joined && conversation.type === 'room' ? ' · Not joined' : ''}
                  </span>
                </span>
                {conversation.unreadCount > 0 && (
                  <span className="unread-badge" aria-label={`${conversation.unreadCount} unread messages`}>
                    {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
                  </span>
                )}
              </>
            );
            return (
              <li key={conversation.id}>
                {conversation.joined || conversation.type === 'dm' ? (
                  <Link
                    to={href}
                    className={`room-item ${conversation.id === activeId ? 'room-item--active' : ''}`}
                    aria-current={conversation.id === activeId ? 'page' : undefined}
                  >
                    {content}
                  </Link>
                ) : (
                  <div
                    className={`room-item room-item--discover ${conversation.id === activeId ? 'room-item--active' : ''}`}
                  >
                    <Link to={href} className="room-item__link">
                      {content}
                    </Link>
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      onClick={() => onJoinRoom(conversation.id)}
                      aria-label={`Join ${conversation.name}`}
                    >
                      <UserPlus size={15} /> Join
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
